// Signed in with no pool to open: why, when the host of the last one took them out (my_removed_pools, migration 410),
// else what to do next. Until the database answers, the usual words.
import { useEffect, useState } from 'react';
import { rpc } from '../lib/supabase';

export function NoPoolWords() {
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => { rpc<string[] | null>('my_removed_pools').then((r) => { if (Array.isArray(r) && r[0]) setFrom(r[0]); }, () => { /* not live yet */ }); }, []);
  return (
    <p className="text-sm text-slate-200">
      {from ? <>The host of <b>{from}</b> took your seat out of the pool. If that’s a mistake, ask them to let you back in: your picks are kept. You can also start a pool of your own.</>
        : 'You’re signed in, but you’re not in a pool yet. Start one of your own, or paste the invite your host sent you.'}
    </p>
  );
}
