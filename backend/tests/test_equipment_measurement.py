import unittest
from equipment_setup import KitContent
from equipment_checklist import KitCheck, check_contents, return_contents
from fastapi import HTTPException

class KitMeasurementTest(unittest.TestCase):
    def test_optional_measurement_and_units(self):
        self.assertEqual(KitContent(name='Clamp',quantity=2).record(),{'name':'Clamp','quantity':2})
        for unit in ['m','cm','mm','in','ft']:
            item=KitContent(name='Hose',quantity=2,measurement_value=1.5,measurement_unit=unit)
            self.assertEqual(item.record()['measurement_unit'],unit)
        for value in [0,-1,float('inf'),float('nan')]:
            with self.assertRaises(ValueError):KitContent(name='Hose',measurement_value=value,measurement_unit='m')
        with self.assertRaises(ValueError):KitContent(name='Hose',measurement_value=1.5)
        with self.assertRaises(ValueError):KitContent(name='Hose',measurement_unit='m')
        with self.assertRaises(ValueError):KitContent(name='Hose',measurement_value=1.5,measurement_unit='yd')

    def test_saved_handover_keeps_original_length_on_return(self):
        expected=[KitContent(name='Hose',quantity=2,measurement_value=1.5,measurement_unit='m').record()]
        check=KitCheck(name='Hose',expected_quantity=2,counted_quantity=2,status='present',reviewed=True)
        summary,_=check_contents(expected,[check],'')
        self.assertIn('1.5 m',summary)
        snapshot=check.model_dump(exclude_none=True)
        registry={'kit_items':[{'name':'Hose','quantity':2,'measurement_value':3,'measurement_unit':'m'}]}
        returned=return_contents(registry,{'checkout_kit_checklist':[snapshot]})
        self.assertEqual(returned[0]['measurement_value'],1.5)
        return_check=KitCheck(**snapshot)
        check_contents(returned,[return_check],'')
        self.assertEqual(return_check.measurement_value,1.5)
        with self.assertRaises(HTTPException):
            check_contents(expected,[KitCheck(**{**snapshot,'measurement_value':9})],'')

    def test_measurement_mode_uses_decimal_amount_instead_of_piece_count(self):
        definition=KitContent(name='Hose',quantity=7.5,quantity_mode='measurement',measurement_unit='m',missing_quantity=0.5,missing_note='Short length').record()
        self.assertNotIn('measurement_value',definition)
        check=KitCheck(name='Hose',quantity_mode='measurement',measurement_unit='m',expected_quantity=7.5,counted_quantity=7.0,status='missing',reviewed=True)
        summary,_=check_contents([definition],[check],'Half a metre missing')
        self.assertIn('7/7.5 m',summary)
        returned=return_contents({'kit_items':[]},{'checkout_kit_checklist':[check.model_dump(exclude_none=True)]})
        self.assertEqual(returned[0]['quantity'],7.5)
        self.assertEqual(returned[0]['quantity_mode'],'measurement')
        with self.assertRaises(HTTPException):check_contents([definition],[check],'')
        with self.assertRaises(ValueError):KitContent(name='Clamp',quantity=1.5)
        with self.assertRaises(ValueError):KitContent(name='Hose',quantity=2,quantity_mode='measurement')
        with self.assertRaises(HTTPException):check_contents([{'name':'Clamp','quantity':2}],[KitCheck(name='Clamp',expected_quantity=2,counted_quantity=1.5,status='missing',reviewed=True)],'Missing')
