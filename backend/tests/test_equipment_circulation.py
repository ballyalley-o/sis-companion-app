import unittest
from equipment_circulation import equipment_status,loan_status
from equipment_handover import tracker_row

class EquipmentCirculationTest(unittest.TestCase):
    def test_permanent_allocation_and_custody_are_independent(self):
        item={'status':'available','registry_status':'Available','asset_status':'Active','allocation':{'kind':'rig','tenure':'permanent','label':'R11','rig_id':'r11'}}
        before=dict(item['allocation'])
        at='2026-12-24T12:00:00+00:00'
        self.assertEqual(equipment_status(item,None,at),'Allocated')
        loan={'equipment_id':'e','id':'loan','status':'out','due_at':'2026-12-25T12:00:00+00:00','rig_number':'R17','driller_name':'Collector','checkout_at':at}
        self.assertEqual(equipment_status(item,loan,at),'Signed out')
        self.assertEqual(equipment_status(item,{**loan,'due_at':'2026-12-23T12:00:00+00:00'},at),'Overdue')
        tracker=tracker_row(item,loan,at)
        self.assertEqual(tracker['tracker_status'],'Signed out')
        self.assertEqual(tracker['current_holder'],'Collector')
        self.assertEqual(tracker['current_holder_rig'],'R17')
        self.assertEqual(tracker['permanent_allocation_label'],'R11')
        self.assertEqual(item['allocation'],before)
        self.assertEqual(equipment_status(item,{**loan,'status':'returned'},at),'Allocated')
        returned=tracker_row(item,{**loan,'status':'returned'},at)
        self.assertEqual(returned['tracker_status'],'Allocated')
        self.assertEqual(returned['current_holder'],'')
        self.assertEqual(equipment_status({**item,'allocation':{'kind':'unassigned'}},None,at),'Available')
        self.assertEqual(equipment_status({**item,'allocation':{'kind':'rig','tenure':'temporary'}},None,at),'Available')
        self.assertEqual(equipment_status({**item,'asset_status':'Inactive'},None,at),'Inactive')
        self.assertEqual(equipment_status({**item,'registry_status':'Needs inspection'},None,at),'Needs inspection')
        self.assertEqual(loan_status({**loan,'due_at':'2026-12-24'},at),'Signed out')
        self.assertEqual(loan_status({**loan,'due_at':at},at),'Signed out')
