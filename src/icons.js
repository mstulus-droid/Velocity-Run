// Line drawings for the garage tiles, 24 x 24: one per part and per look.

const LINES = {
  engine: 'M7 8h7l3 3h2v-2h2v8h-2v-2h-2l-2 3H8l-3-3H3v-5h2zM8 8V5h5M10.5 5v3',
  turbo: 'M12 6a6.5 6.5 0 1 0 6.5 6.5V4H21M12 6h9M12 9.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 9.5v3l2.6 1.5M12 12.5 9.4 14',
  gearbox: 'M6 6v12M12 6v12M18 6v6M6 12h12M6 4.6v0M12 4.6v0M18 4.6v0M6 19.4v0M12 19.4v0',
  grip: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M18.4 5.6l-1.5 1.5M7.1 16.9l-1.5 1.5',
  aero: 'M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7a2 2 0 1 1-2 2',
  brake: 'M11 4a8 8 0 1 0 8 8M11 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M15 3l5 5-2 3-6-6zM11 6.5v0M6 10v0M7 16v0M13 17v0',
  tank: 'M9 8a3 3 0 0 1 6 0v12a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM12 5V3M9.5 3h5M9 12h6M9 16h6',
  damper: 'M4 18 8 6h8l4 12zM8 6l8 12M16 6 8 18M4 18h16M6 12h12',
  magnet: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4',
  paint: 'M4 5h13v5H4zM17 7h3v5h-8v3M10.5 15h3v6h-3z',
  finish: 'M12 3l2.2 6.3L21 12l-6.8 2.7L12 21l-2.200-6.300L3 12l6.800-2.700zM19 3v4M17 5h4',
  stripe: 'M8 3h8l3 6v12H5V9zM10 3v18M14 3v18',
  rim: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M12 10V5M13.900 11.400l4.800-1.600M13.200 13.600l2.900 4.100M10.800 13.600l-2.900 4.100M10.100 11.400 5.300 9.800',
  wing: 'M3 7l18-2v3L3 10zM8 9.500V16M16 8.600V16M4 19c4-3 12-3 16 0',
  glow: 'M4 12l2-5h12l2 5v3H4zM7 15v1M17 15v1M4 19h16M7 22h10',
  cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 4 5M17 6h3c0 3-1 5-4 5M12 14v4M8 21h8M9.500 18h5v3',
  flame: 'M13 2c1 5 6 7 6 13a7 7 0 0 1-14 0c0-3 1-5 3-7 0 2 1 3 2 3 2-2 1-6 3-9',
};
/** The rumble's powers, 48 x 48, in colour: they have to be told apart at a glance, at speed, on a phone. */
const ART = {
  twister: '<path d="M5 9c0-5 38-5 38 0 0 5-8 6-9 11-1 4 0 6-4 10-3 3-5 6-3 13-8-2-10-8-8-13 1-4-2-5-4-8C12 17 5 15 5 9z" fill="#eef5ff"/><path d="M8 11.500c7 4 25 4 32 0M14 20.500c5 3 14 3 19 0M19 29.500c3 2 7 2 10 0" fill="none" stroke="#6f8bbd" stroke-width="3.200"/><path d="M38 24l5 2-3 4zM5 27l5-1-1 5zM35 36l4 1-2 4z" fill="#ffc53d" stroke-width="1.400"/>',
  bolt: '<path d="M29 2 8 27h12l-5 19 25-27H27z" fill="#ffd52b"/><path d="M26 9 15 23.500h8" fill="none" stroke="#fffbe0" stroke-width="2.600"/>',
  bumper: '<path d="M1 34v-9l5-2 4-9h11l6 9 4 2v9z" fill="#ffd52b"/><path d="M10 22l2.500-5h7l3.500 5z" fill="#1d2b45" stroke="none"/><circle cx="8.500" cy="35" r="4.500" fill="#39404f"/><circle cx="23.500" cy="35" r="4.500" fill="#39404f"/><path d="M31 15h4l4 10-4 13h-4z" fill="#dfe7f2"/><path d="M41 14l4-5M43.500 25H48M41 36l4 5" stroke="#fff" stroke-width="3.400"/>',
  wave: '<circle cx="24" cy="24" r="21.500" fill="none" stroke="#ffb3dc" stroke-width="2.600"/><circle cx="24" cy="24" r="15.500" fill="none" stroke="#fff" stroke-width="4"/><rect x="18.500" y="13.500" width="11" height="21" rx="4" fill="#ffd52b"/><path d="M20.500 20h7M20.500 29.500h7" stroke="#1d2b45" stroke-width="3"/>',
  oil: '<path d="M3 38c0-5 8-7 15-6 4-5 13-3 14 1 8-1 13 2 13 6 0 5-12 7-22 7S3 44 3 38z" fill="#17101f"/><path d="M10 39c4-3 8-2 11-2" fill="none" stroke="#c58bff" stroke-width="2.600"/><g transform="rotate(38 25 17)"><rect x="16" y="3" width="18" height="25" rx="2.500" fill="#e8453c"/><path d="M16 11h18M16 20h18" stroke-width="2.600"/></g><path d="M12.500 25c2.500 3 3.500 4.500 3.500 6.500a3.500 3.500 0 0 1-7 0c0-2 1-3.500 3.500-6.500z" fill="#17101f" stroke="#c58bff" stroke-width="1.400"/>',
  shield: '<path d="M24 3l18 6v13c0 12-7 19-18 23C13 41 6 34 6 22V9z" fill="#eaffff"/><path d="M24 9l12.500 4.200V22c0 8.500-4.700 13.700-12.500 17z" fill="#37c6ea" stroke="none"/><path d="M24 9 11.500 13.200V22c0 8.500 4.700 13.700 12.500 17z" fill="#7fe9ff" stroke="none"/>',
};
export function powerIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('aria-hidden', 'true'); svg.innerHTML = ART[name];
  return svg;
}
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', LINES[name]); svg.append(p);
  return svg;
}
