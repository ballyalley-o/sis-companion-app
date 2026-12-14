"""Asset assignment is independent of physical storage and temporary loan custody."""
from datetime import date
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

GROUPS = ('QLD', 'NSW', 'Direct Sensing', 'Townsville', 'Albury', 'National', 'NSW Workshop', 'QLD Workshop', 'Remediation', 'Business Development')
GROUP_STATE = {'QLD': 'QLD', 'QLD Workshop': 'QLD', 'Townsville': 'QLD', 'NSW': 'NSW', 'NSW Workshop': 'NSW', 'Albury': 'NSW'}

class AllocationIn(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    kind: Literal['rig', 'state', 'group', 'unassigned']
    rig_id: str | None = Field(default=None, max_length=200)
    group: str = Field(default='', max_length=80)
    tenure: Literal['permanent', 'temporary'] = 'permanent'
    until: date | None = None
    reason: str = Field(min_length=3, max_length=500)
    expected_version: int = Field(ge=0)

    @model_validator(mode='after')
    def target(self):
        if self.kind == 'rig' and (not self.rig_id or self.group):
            raise ValueError('Choose one rig')
        if self.kind != 'rig' and self.rig_id:
            raise ValueError('Only rig allocations can have a rig ID')
        if self.kind == 'state' and self.group not in ('QLD', 'NSW'):
            raise ValueError('Choose QLD or NSW')
        if self.kind == 'group' and self.group not in GROUPS:
            raise ValueError('Choose an allocation group')
        if self.kind == 'unassigned' and self.group:
            raise ValueError('An unassigned asset cannot have a group')
        if self.tenure == 'permanent' and self.until:
            raise ValueError('Permanent allocations do not have an end date')
        return self
