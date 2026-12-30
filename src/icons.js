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
  bolt: 'M13 2 5 13.500h6L9.500 22 19 10h-6.500z',
  oil: 'M12 3c4 5.500 6 8 6 11a6 6 0 0 1-12 0c0-3 2-5.500 6-11zM9 14.500a3 3 0 0 0 3 3',
  bumper: 'M2.500 13c5-4.500 14-4.500 19 0v5c-5-4-14-4-19 0zM8 10.300v5M16 10.300v5M12 2.500v4M5.500 4.500l1.800 3M18.500 4.500l-1.800 3',
  twister: 'M4 4h16M6 8h13M8 12h9M10 16h5M12 20h2',
  wave: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M8 6.500a7 7 0 0 0 0 11M16 6.500a7 7 0 0 1 0 11M4.500 3.500a12 12 0 0 0 0 17M19.500 3.500a12 12 0 0 1 0 17',
  cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 4 5M17 6h3c0 3-1 5-4 5M12 14v4M8 21h8M9.500 18h5v3',
  shield: 'M12 3l8 3v5.500c0 5-3.500 8-8 9.500-4.500-1.500-8-4.500-8-9.500V6z',
  flame: 'M13 2c1 5 6 7 6 13a7 7 0 0 1-14 0c0-3 1-5 3-7 0 2 1 3 2 3 2-2 1-6 3-9',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', LINES[name]); svg.append(p);
  return svg;
}
