// Shared 24-unit grid so hardware symbols and editor tools align in the library.
const symbols = {
  events: <><path d="M5 21V4m0 1c6-5 8 4 15 0v10c-7 4-9-5-15 0"/><path d="M3 21h4"/></>,
  control: <path d="M3 11V9a4 4 0 0 1 4-4h12l-3-3m3 3-3 3m5 5v2a4 4 0 0 1-4 4H5l3 3m-3-3 3-3"/>,
  digital: <><path d="M2 17h4V7h6v10h6V7h4"/><circle cx="2" cy="17" r="1" fill="currentColor" stroke="none"/></>,
  analog: <path d="M2 12c2.7 0 2.4-7 5-7s2.4 14 5 14 2.4-14 5-14 2.3 7 5 7"/>,
  logic: <><path d="m8 12 8-6m-8 6 8 6"/><circle cx="5.5" cy="12" r="2.7"/><circle cx="18.5" cy="5" r="2.7"/><circle cx="18.5" cy="19" r="2.7"/></>,
  variable: <path d="M6.4 3.5C2 8 2 16 6.4 20.5m11.2-17C22 8 22 16 17.6 20.5M9 9l6 6m0-6-6 6"/>,
  lcd: <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 10h12M6 14h7"/></>,
  serial: <><rect x="2.5" y="4" width="19" height="16" rx="3.3"/><path d="m6.5 9 3.2 3-3.2 3m6.5 0h4"/></>,
  setup: <><circle cx="12" cy="12" r="9"/><path fill="currentColor" stroke="none" d="M10 8a.7.7 0 0 0-1 .65v6.7a.7.7 0 0 0 1 .65l6-3.35a.75.75 0 0 0 0-1.3Z"/></>,
  loop: <path d="M4.5 7.5a8.6 8.6 0 1 1-.9 7.5M4 3v5h5"/>,
  add: <path d="M12 4v16M4 12h16"/>,
  board: <><rect x="4" y="4" width="16" height="16" rx="3"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.3"/><path d="M9 2v2m6-2v2M9 20v2m6-2v2M2 9h2m-2 6h2m16-6h2m-2 6h2"/></>,
  resistor: <><path d="M1 12h4m14 0h4"/><rect x="5" y="8" width="14" height="8" rx="2.2"/><path d="M9 8v8m6-8v8"/></>,
  led: <path d="M5 16h14M7 16v-6a5 5 0 1 1 10 0v6m-7 0v6m4-6v4M3.5 5.5 2 4m18.5 1.5L22 4M12 2V1"/>,
  wire: <><circle cx="4.5" cy="16.5" r="2.5"/><circle cx="19.5" cy="7.5" r="2.5"/><path d="M7 16.5h2a3 3 0 0 0 3-3v-3a3 3 0 0 1 3-3h2"/></>,
  file: <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7Zm0 0v5h5M9 12h6m-6 4h4"/>,
  function: <path d="M4 20c7 1 3-18 11-16M5 10h10m-2 4 6 6m0-6-6 6"/>,
  library: <path d="M4 4v16M8 4v16m4-15 2-1 6 15-2 1ZM4 8h4m-4 9h4"/>,
  search: <><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></>,
  next: <path d="m9 5 7 7-7 7"/>,
};

export type SymbolName = keyof typeof symbols;

export function LibraryIcon({ name }: { name: SymbolName }) {
  return <svg className="library-icon" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" focusable="false">{symbols[name]}</svg>;
}

export function LibrarySearch({ label, placeholder = label, value, change, submit }: {
  label: string; placeholder?: string; value: string; change: (query: string) => void; submit?: () => void;
}) {
  return <label className="search">
    <LibraryIcon name="search" />
    <input type="search" aria-label={label} placeholder={placeholder} value={value}
      aria-keyshortcuts="Control+k" onChange={event=>change(event.target.value)}
      onKeyDown={event=>{
        if (event.key === 'Enter') submit?.();
        if (event.key === 'Escape') {
          event.preventDefault();
          if (value) change('');
          else event.currentTarget.blur();
        }
      }} />
    {!value && <kbd aria-hidden="true">Ctrl K</kbd>}
  </label>;
}
