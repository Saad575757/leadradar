'use client';
import { STAGES, type Stage } from '@/db/schema';
import { setStageAction } from '@/actions/outreach';
import { STAGE_LABEL } from './ui';

export default function StageSelect({ id, stage, className = 'input !py-1 !text-xs' }: { id: number; stage: Stage; className?: string }) {
  return (
    <form action={setStageAction}>
      <input type="hidden" name="id" value={id} />
      <select name="stage" defaultValue={stage} className={className} onChange={(e) => e.currentTarget.form?.requestSubmit()} aria-label="Stage">
        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
      </select>
    </form>
  );
}
