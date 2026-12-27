// When something locks, for words read away from the page (a message, a preview the Worker writes, a calendar entry):
// a group chat spans time zones and is read hours later: the day and the hour in New York, named, never "in 3 hours"
const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York' });
const HOUR = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
export const lockEt = (iso: string) => `${DAY.format(new Date(iso))} at ${HOUR.format(new Date(iso)).replace(':00', '').replace(/\s/g, ' ')} Eastern`;
