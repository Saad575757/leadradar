import { runJob } from '@/lib/jobs';
import { classifyPending } from './classify-job';
import { sendDigest } from './digest';
import { fetchSources } from './fetch';
import { notifyHotLeads } from './notify';

export const runRadar = () => runJob('radar', async () => {
  const fetched = await fetchSources();
  const classified = await classifyPending();
  const notified = await notifyHotLeads();
  return { fetched, classified, notified };
});

export const runDigest = () => runJob('digest', async () => ({ ...(await sendDigest()) }));
