import { useEffect, useMemo, useState } from "react"
import { Platform, View } from "react-native"
import Constants, { ExecutionEnvironment } from "expo-constants"
import * as AuthSession from "expo-auth-session"
import * as WebBrowser from "expo-web-browser"
import { useQueryClient } from "@tanstack/react-query"
import { api, setToken } from "lib/api"
import { useApi } from "lib/hook"
import { PATH } from "route/path"
import { useAuth } from "state/auth"
import { Body, Button, Field, StatusPill, useToast } from "component/ui"
import { spacing } from "design/theme"

WebBrowser.maybeCompleteAuthSession()

type Challenge = { id: string; nonce: string; client_id: string; tenant_id: string }
type MicrosoftConfig = { enabled: boolean; tenant_id?: string; client_id?: string }
const platform = Platform.OS === "web" ? "web" : "native"
const expoGo = Platform.OS !== "web" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient

function Authorization({ challenge, purpose, onFinish }: { challenge: Challenge; purpose: "login" | "link"; onFinish: () => void }) {
  const toast = useToast()
  const query = useQueryClient()
  const { loginWithMicrosoft, refreshUser } = useAuth()
  const [busy, setBusy] = useState(false)
  const redirectUri = AuthSession.makeRedirectUri({ scheme: "frontend", path: PATH.MICROSOFT_CALLBACK.slice(1) })
  const discovery = useMemo(() => ({
    authorizationEndpoint: `https://login.microsoftonline.com/${challenge.tenant_id}/oauth2/v2.0/authorize`,
    tokenEndpoint: `https://login.microsoftonline.com/${challenge.tenant_id}/oauth2/v2.0/token`,
  }), [challenge.tenant_id])
  const [request, , prompt] = AuthSession.useAuthRequest({
    clientId: challenge.client_id,
    redirectUri,
    responseType: AuthSession.ResponseType.Code,
    scopes: ["openid", "profile", "email"],
    usePKCE: true,
    extraParams: { nonce: challenge.nonce, prompt: "select_account" },
  }, discovery)
  const authorize = async () => {
    setBusy(true)
    let verifying = false
    try {
      // Open directly from the button event, before any network await.
      const response = await prompt()
      if (response.type !== "success") {
        toast(response.type === "cancel" || response.type === "dismiss" ? "Microsoft sign-in cancelled" : "Microsoft sign-in could not start", "info")
        return
      }
      if (!request?.codeVerifier || !response.params.code) throw new Error("Missing authorization code")
      const token = await AuthSession.exchangeCodeAsync({ clientId: challenge.client_id, code: response.params.code, redirectUri, extraParams: { code_verifier: request.codeVerifier } }, discovery)
      if (!token.idToken) throw new Error("Microsoft did not return an identity token")
      verifying = true
      if (purpose === "login") await loginWithMicrosoft(challenge.id, token.idToken)
      else {
        const result = await api<{ access_token: string }>("/account/microsoft", { method: "POST", body: { challenge_id: challenge.id, id_token: token.idToken } })
        await setToken(result.access_token)
        await refreshUser()
        await query.invalidateQueries()
        toast("Microsoft account connected")
      }
    } catch (error) {
      toast(verifying && error instanceof Error ? error.message : "Microsoft could not complete sign-in. Check the app registration and redirect URI.", "error")
    } finally {
      setBusy(false)
      onFinish()
    }
  }
  return <Button testID={`microsoft-${purpose}-button`} title={purpose === "login" ? "Sign in with Microsoft" : "Connect Microsoft"} icon="microsoft" variant="secondary" loading={busy} disabled={!request} onPress={() => { void authorize() }} />
}

export function MicrosoftSignIn() {
  const config = useApi<MicrosoftConfig>("/auth/microsoft/config")
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState("")
  useEffect(() => {
    if (!config.data?.enabled || expoGo) return
    let active = true
    api<Challenge>("/auth/microsoft/challenge", { method: "POST", body: { platform } }).then(value => { if (active) { setChallenge(value); setError("") } }).catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [config.data?.enabled, config.data?.tenant_id, config.data?.client_id, retry])
  if (expoGo) return <Body>Microsoft sign-in requires a development build. Password sign-in remains available in Expo Go.</Body>
  if (config.isError) return <Button title="Retry Microsoft setup check" variant="ghost" onPress={() => { void config.refetch() }} />
  if (!config.data?.enabled) return <View style={{ gap: spacing.sm }}><Button title="Sign in with Microsoft" icon="microsoft" variant="secondary" disabled onPress={() => {}} /><Body>Microsoft sign-in needs administrator setup.</Body></View>
  return <View style={{ gap: spacing.sm }}>
    {challenge ? <Authorization key={challenge.id} challenge={challenge} purpose="login" onFinish={() => { setChallenge(null); setRetry(value => value + 1) }} /> : <Button title={error ? "Retry Microsoft sign-in" : "Preparing Microsoft sign-in"} variant="secondary" disabled={!error} onPress={() => setRetry(value => value + 1)} />}
    {!!error && <Body>{error}</Body>}
  </View>
}

export function MicrosoftConnect({ connected }: { connected: boolean }) {
  const config = useApi<MicrosoftConfig>("/auth/microsoft/config")
  const toast = useToast()
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  if (connected) return <StatusPill status="available" label="Microsoft connected" />
  if (expoGo) return <Body>Connect Microsoft from the web app or a development build. Expo Go uses password sign-in.</Body>
  if (!config.data?.enabled) return <Body>Microsoft sign-in is not configured yet.</Body>
  return <View style={{ gap: spacing.md }}>
    <Body>Connect your Microsoft work account while signed in. Your SIS role and warehouse permissions stay the same.</Body>
    {challenge ? <Authorization challenge={challenge} purpose="link" onFinish={() => setChallenge(null)} /> : <>
      <Field label="Current SIS password" secureTextEntry value={password} onChangeText={setPassword} autoComplete="current-password" />
      <Button title="Prepare Microsoft connection" variant="secondary" disabled={!password} loading={busy} onPress={async () => {
        setBusy(true)
        try {
          setChallenge(await api<Challenge>("/account/microsoft/challenge", { method: "POST", body: { platform, current_password: password } }))
          setPassword("")
        } catch (error) { toast(error instanceof Error ? error.message : "Could not prepare Microsoft connection", "error") }
        finally { setBusy(false) }
      }} />
    </>}
  </View>
}
