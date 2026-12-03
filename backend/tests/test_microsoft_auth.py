"""Microsoft identity and admin-email checks use generated keys and an isolated database."""
import copy
from datetime import datetime, timedelta, timezone
import io
import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch
import bcrypt
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError
from account_api import register_account_routes
from microsoft_auth import MicrosoftConfig, MicrosoftVerifier, register_microsoft_routes

TENANT = '11111111-1111-4111-8111-111111111111'
CLIENT = '22222222-2222-4222-8222-222222222222'
OBJECT = '33333333-3333-4333-8333-333333333333'

def matches(row, query):
    for key, expected in query.items():
        if key == '$or':
            if not any(matches(row, branch) for branch in expected): return False
            continue
        value = row.get(key)
        if isinstance(expected, dict):
            if '$gt' in expected and not (value is not None and value > expected['$gt']): return False
            if '$exists' in expected and (key in row) != expected['$exists']: return False
        elif value != expected: return False
    return True

class Collection:
    def __init__(self, rows=None): self.rows = rows or []
    async def find_one(self, query, projection=None):
        return copy.deepcopy(next((row for row in self.rows if matches(row, query)), None))
    async def count_documents(self, query): return sum(matches(row, query) for row in self.rows)
    async def insert_one(self, row): self.rows.append(copy.deepcopy(row))
    async def update_one(self, query, update):
        row = next((row for row in self.rows if matches(row, query)), None)
        if row is None: return SimpleNamespace(modified_count=0)
        for field in ('email', 'microsoft_key'):
            value = update.get('$set', {}).get(field)
            if value and any(other is not row and other.get(field) == value for other in self.rows): raise DuplicateKeyError('duplicate')
        row.update(update.get('$set', {}))
        for field, value in update.get('$inc', {}).items(): row[field] = row.get(field, 0) + value
        return SimpleNamespace(modified_count=1)
    async def find_one_and_update(self, query, update):
        old = await self.find_one(query)
        if old: await self.update_one(query, update)
        return old

class AuthenticationTest(unittest.TestCase):
    def setUp(self):
        self.password = 'Administrator-password-123'
        self.admin = {'id':'a', 'name':'Admin', 'role':'admin', 'email':'admin@example.com', 'active':True, 'password_hash':bcrypt.hashpw(self.password.encode(), bcrypt.gensalt()).decode()}
        self.db = SimpleNamespace(users=Collection([self.admin]), microsoft_challenges=Collection())
        self.current = 'a'
        self.audit = AsyncMock()
        self.claims = {'oid':OBJECT, 'tid':TENANT}
        self.verify = SimpleNamespace(verify=lambda token, nonce: self.claims)
        async def current(): return await self.db.users.find_one({'id':self.current})
        def roles(*allowed):
            async def check(user=Depends(current)):
                if user['role'] not in allowed: raise HTTPException(403)
                return user
            return check
        def public(user): return {key:user.get(key) for key in ('id','email','role')}
        def token(user): return 'session-' + str(user.get('token_version',0))
        api = APIRouter()
        register_account_routes(api, self.db, current, roles, public, self.audit, token, lambda:'now', lambda:'id')
        self.config = MicrosoftConfig(TENANT,CLIENT)
        register_microsoft_routes(api, self.db, current, public, token, self.audit, lambda:'now', self.config, self.verify)
        app = FastAPI(); app.include_router(api); self.client = TestClient(app)
    def challenge(self, purpose='login'):
        path = '/auth/microsoft/challenge' if purpose == 'login' else '/account/microsoft/challenge'
        body = {'platform':'web'}
        if purpose == 'link': body['current_password']=self.password
        result = self.client.post(path,json=body)
        self.assertEqual(result.status_code,200)
        return result.json()
    def credential(self, challenge): return {'challenge_id':challenge['id'],'id_token':'test-token'}
    def test_admin_email_requires_password_and_preserves_role(self):
        result=self.client.post('/account/email',json={'email':' New.Admin@example.com ','current_password':self.password})
        self.assertEqual(result.status_code,200)
        self.assertEqual(result.json()['user']['email'],'new.admin@example.com')
        self.assertEqual(result.json()['access_token'],'session-1')
        self.assertEqual(self.admin['role'],'admin')
        self.assertNotIn(self.password,str(self.audit.call_args))
    def test_wrong_password_invalid_and_duplicate_email(self):
        self.assertEqual(self.client.post('/account/email',json={'email':'new@example.com','current_password':'wrong'}).status_code,400)
        self.assertEqual(self.client.post('/account/email',json={'email':'bad','current_password':self.password}).status_code,422)
        self.db.users.rows.append({'id':'other','email':'other@example.com'})
        self.assertEqual(self.client.post('/account/email',json={'email':'other@example.com','current_password':self.password}).status_code,409)
    def test_non_admin_cannot_change_email(self):
        self.admin['role']='administrator_2'
        self.assertEqual(self.client.post('/account/email',json={'email':'new@example.com','current_password':self.password}).status_code,403)
    def test_unknown_identity_never_auto_links_by_email(self):
        self.claims['email']='admin@example.com'
        result=self.client.post('/auth/microsoft',json=self.credential(self.challenge()))
        self.assertEqual(result.status_code,403)
        self.assertNotIn('microsoft_key',self.admin)
        self.assertEqual(len(self.db.users.rows),1)
    def test_explicit_link_then_login_with_single_use_nonce(self):
        challenge=self.challenge('link')
        result=self.client.post('/account/microsoft',json=self.credential(challenge))
        self.assertEqual(result.status_code,200)
        self.assertEqual(self.admin['microsoft_key'],TENANT+':'+OBJECT)
        self.assertEqual(self.admin['role'],'admin')
        self.assertEqual(self.client.post('/account/microsoft',json=self.credential(challenge)).status_code,401)
        login=self.challenge()
        self.assertEqual(self.client.post('/auth/microsoft',json=self.credential(login)).status_code,200)
        self.assertEqual(self.client.post('/auth/microsoft',json=self.credential(login)).status_code,401)
    def test_link_challenge_requires_password_and_cannot_log_in(self):
        self.assertEqual(self.client.post('/account/microsoft/challenge',json={'platform':'web','current_password':'wrong'}).status_code,400)
        self.assertEqual(self.client.post('/auth/microsoft',json=self.credential(self.challenge('link'))).status_code,401)
    def test_expired_and_revoked_challenge(self):
        challenge=self.challenge()
        self.db.microsoft_challenges.rows[0]['expires_at']=datetime.now(timezone.utc)-timedelta(minutes=1)
        self.assertEqual(self.client.post('/auth/microsoft',json=self.credential(challenge)).status_code,401)
        linked=self.challenge('link')
        self.admin['token_version']=1
        self.assertEqual(self.client.post('/account/microsoft',json=self.credential(linked)).status_code,401)
    def test_identity_already_linked_to_other_user(self):
        self.db.users.rows.append({'id':'other','active':True,'microsoft_key':TENANT+':'+OBJECT})
        self.assertEqual(self.client.post('/account/microsoft',json=self.credential(self.challenge('link'))).status_code,409)
    def test_disabled_linked_user_cannot_login(self):
        self.admin.update(microsoft_key=TENANT+':'+OBJECT,active=False)
        self.assertEqual(self.client.post('/auth/microsoft',json=self.credential(self.challenge())).status_code,403)
    def test_email_change_retains_immutable_microsoft_link(self):
        self.admin['microsoft_key']=TENANT+':'+OBJECT
        self.assertEqual(self.client.post('/account/email',json={'email':'new@example.com','current_password':self.password}).status_code,200)
        self.assertEqual(self.admin['microsoft_key'],TENANT+':'+OBJECT)
        self.assertEqual(self.client.post('/auth/microsoft',json=self.credential(self.challenge())).status_code,200)
    def test_unconfigured_login_is_disabled(self):
        self.config.client_id = ''
        self.assertFalse(self.client.get('/auth/microsoft/config').json()['enabled'])
        self.assertEqual(self.client.post('/auth/microsoft/challenge',json={'platform':'web'}).status_code,503)
        self.assertEqual(len(self.db.microsoft_challenges.rows),0)
    def test_link_rejects_concurrent_session_revocation(self):
        challenge = self.challenge('link')
        def concurrent_change(token, nonce):
            self.admin['token_version'] = 1
            return self.claims
        self.verify.verify = concurrent_change
        self.assertEqual(self.client.post('/account/microsoft',json=self.credential(challenge)).status_code,409)
        self.assertNotIn('microsoft_key',self.admin)
    def test_config_is_public_ids_only(self):
        result=self.client.get('/auth/microsoft/config').json()
        self.assertEqual(set(result),{'enabled','tenant_id','client_id'})
        self.assertTrue(result['enabled'])

class VerifierTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    def setUp(self):
        self.verifier=MicrosoftVerifier(MicrosoftConfig(TENANT,CLIENT))
        self.verifier.keys=SimpleNamespace(get_signing_key_from_jwt=lambda token:SimpleNamespace(key=self.key.public_key()))
        now=datetime.now(timezone.utc)
        self.claims={'iss':f'https://login.microsoftonline.com/{TENANT}/v2.0','aud':CLIENT,'tid':TENANT,'oid':OBJECT,'sub':'subject','nonce':'nonce','iat':now,'exp':now+timedelta(minutes=5)}
    def signed(self,**changes): return jwt.encode({**self.claims,**changes},self.key,algorithm='RS256')
    def test_valid_signature_and_claims(self): self.assertEqual(self.verifier.verify(self.signed(),'nonce')['oid'],OBJECT)
    def test_wrong_audience_tenant_issuer_nonce_expiry(self):
        for changes in ({'aud':'other'},{'tid':CLIENT},{'iss':'https://untrusted.example'},{'nonce':'wrong'},{'exp':datetime.now(timezone.utc)-timedelta(minutes=2)}):
            with self.subTest(changes=changes), self.assertRaises((jwt.PyJWTError,ValueError)): self.verifier.verify(self.signed(**changes),'nonce')
    def test_required_claims_cannot_be_omitted(self):
        for field in ('nonce','oid','tid','sub','exp'):
            claims = {key:value for key,value in self.claims.items() if key != field}
            with self.subTest(field=field), self.assertRaises(jwt.PyJWTError):
                self.verifier.verify(jwt.encode(claims,self.key,algorithm='RS256'),'nonce')
    def test_wrong_signature_and_algorithm(self):
        other=rsa.generate_private_key(public_exponent=65537,key_size=2048)
        with self.assertRaises(jwt.PyJWTError): self.verifier.verify(jwt.encode(self.claims,other,algorithm='RS256'),'nonce')
        with self.assertRaises(ValueError): self.verifier.verify(jwt.encode(self.claims,'a'*32,algorithm='HS256'),'nonce')

if __name__=='__main__': unittest.main()
