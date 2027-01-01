"""Allocation ownership is separate from loan custody and maintenance state."""
from datetime import datetime, timezone

STATUS = {'available':'Available','checked_out':'Signed out','maintenance':'Needs inspection'}
def permanent_allocation(item):
    allocation=item.get('allocation') or {}
    return allocation.get('kind') in ('rig','state','group') and allocation.get('tenure','permanent')=='permanent'
def permanent_allocation_query():
    return {'allocation.kind':{'$in':['rig','state','group']},'allocation.tenure':{'$ne':'temporary'}}
def overdue(loan,at):
    due=loan.get('due_at')
    if not due:return False
    if len(due)==10:return due<at[:10]
    try:
        def parse(value):
            date=datetime.fromisoformat(value.replace('Z','+00:00'))
            return date if date.tzinfo else date.replace(tzinfo=timezone.utc)
        return parse(due)<parse(at)
    except ValueError:return due<at

def loan_status(loan,at):
    if loan.get('status')=='out':return 'Overdue' if overdue(loan,at) else 'Signed out'
    return 'Returned'
def equipment_status(item,loan,at):
    if (item.get('attached_to') or {}).get('removable') and not (loan and loan.get('status')=='out' and overdue(loan,at)):
        return 'Attached'
    if loan and loan.get('status')=='out':return loan_status(loan,at)
    if item.get('status')=='checked_out':return 'Signed out'
    if (item.get('asset_status') or 'Active')!='Active':return item['asset_status']
    status=item.get('registry_status') or STATUS.get(item.get('status'),item.get('status',''))
    if status=='Available' and item.get('attached_to'):return 'Attached'
    return 'Allocated' if status=='Available' and permanent_allocation(item) else status
