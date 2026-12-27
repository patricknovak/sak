// "Print a sheet for the wall", beside the host's invite, while the pool has an NFL playoff bracket to fill in or one
// coming (src/lib/bracketSheet.ts). For the host only, and not in the store app: its web view has no print sheet.
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useLeague } from '../lib/store';
import { isNativeApp } from '../lib/platform';
import { sheetFor } from '../lib/bracketSheet';

export function SheetLink({ games, coming, className = '' }: { games: Parameters<typeof sheetFor>[0]; coming: string | null | undefined; className?: string }) {
  const { me } = useLeague();
  if (!me?.is_commish || isNativeApp() || !sheetFor(games, coming)) return null;
  return (
    <Link to="/bracket-sheet" className={`inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-sky-300 hover:text-sky-200 ${className}`}>
      <Printer className="h-4 w-4 shrink-0" /> Print the bracket with a code to join
    </Link>
  );
}
