export interface Guidance { id: string; title: string; steps: string[] }

export const GUIDANCE_NOTE =
  'General guidance based on standard public-safety advice (for example Ready.gov and the US National Weather Service). Always follow instructions from your local officials first.';

// Order matters: the first matching rule wins, so specific hazards come before general ones.
const RULES: { id: string; match: RegExp; title: string; steps: string[] }[] = [
  { id: 'tsunami', match: /tsunami/i, title: 'Tsunami', steps: [
    'If you are near the coast and feel strong or long shaking, or you get a warning, move inland or to high ground immediately.',
    'Do not wait for an official warning if the signs are clear — and never go to the shore to watch.',
    'Stay away until officials say it is safe; waves can keep coming for hours.' ] },
  { id: 'earthquake', match: /earthquake|seismic/i, title: 'Earthquake', steps: [
    'Drop to your hands and knees, cover your head and neck, and hold on to something sturdy.',
    'Stay away from windows, mirrors and heavy furniture. If outdoors, move away from buildings, trees and power lines.',
    'Expect aftershocks. Once it stops, check for injuries and gas leaks before moving.' ] },
  { id: 'tornado', match: /tornado|funnel/i, title: 'Tornado', steps: [
    'Go to a basement, storm cellar or an interior room on the lowest floor, away from windows.',
    'Cover your head and neck. A mattress, helmet or sturdy table adds protection.',
    'Mobile homes are not safe — move to a sturdy building. If you are in a car, get to the nearest solid shelter; do not shelter under an overpass.' ] },
  { id: 'flood', match: /flood|storm surge|dam |levee/i, title: 'Flood', steps: [
    'Move to higher ground now. Do not wait for water to reach you.',
    'Never walk, swim or drive through floodwater — turn around. Just 15 cm (6 in) of moving water can knock you down; 30 cm (1 ft) can carry a car.',
    'Follow evacuation orders, avoid low-lying areas and keep clear of downed power lines.' ] },
  { id: 'hurricane', match: /hurricane|typhoon|cyclone|tropical/i, title: 'Hurricane / cyclone', steps: [
    'If an evacuation order is issued for your area, leave early and follow the designated routes.',
    'If staying, shelter in a small interior room away from windows; keep at least 3 days of water, food and medicines.',
    'Stay indoors until officials say it is safe — the calm “eye” is followed by more wind. Avoid floodwater and fallen lines afterwards.' ] },
  { id: 'wildfire', match: /wildfire|fire weather|red flag|brush fire|forest fire|\bfire\b/i, title: 'Wildfire', steps: [
    'Be ready to leave: know two routes out, keep a go-bag (documents, medicines, chargers, water) and fuel in your vehicle.',
    'If told to evacuate, go immediately — do not wait to see the fire.',
    'Close windows and doors, and limit smoke exposure indoors; an N95 / FFP2 mask helps if you must go outside.' ] },
  { id: 'volcano', match: /volcan|ashfall|eruption/i, title: 'Volcano', steps: [
    'Follow evacuation orders and stay out of designated danger zones.',
    'During ashfall stay indoors, close windows, and use a dust mask or damp cloth if you must go out. Protect eyes and skin.',
    'Keep ash out of water supplies and do not drive unless necessary.' ] },
  { id: 'storm', match: /thunderstorm|lightning|severe storm|damaging wind|high wind|wind advisory|gale|squall/i, title: 'Thunderstorm / high wind', steps: [
    'Go indoors. If you can hear thunder, you are close enough to be struck — wait 30 minutes after the last thunder.',
    'Stay away from windows and avoid using plumbing or corded electronics.',
    'Secure or bring in loose outdoor items, and watch for falling branches and power lines.' ] },
  { id: 'winter', match: /winter|blizzard|snow|ice storm|freez|frost|wind chill|cold/i, title: 'Winter weather / cold', steps: [
    'Avoid travel. If you must go out, tell someone your route and keep blankets, water and a charged phone in the car.',
    'Dress in layers and keep dry. Check on older neighbours and anyone who lives alone.',
    'Never run generators, grills or camp stoves indoors — carbon monoxide is deadly.' ] },
  { id: 'heat', match: /heat|excessive temperature/i, title: 'Extreme heat', steps: [
    'Drink water regularly, even if you do not feel thirsty, and spend the hottest hours in a cool or air-conditioned place.',
    'Never leave children or pets in a parked vehicle. Check on older neighbours and people who live alone.',
    'Avoid strenuous activity. Dizziness, confusion or very hot dry skin are emergencies — call for help.' ] },
  { id: 'air', match: /air quality|smoke|dust|haze|ozone/i, title: 'Poor air quality', steps: [
    'Limit time outdoors and avoid hard exercise outside.',
    'Keep windows and doors closed; use a HEPA purifier or a well-fitted filter if you have one.',
    'An N95 / FFP2 mask helps outside. People with asthma or heart conditions should keep medicines close.' ] },
  { id: 'fog', match: /fog|visibility/i, title: 'Dense fog', steps: [
    'Slow down, use low-beam headlights and leave extra distance. Avoid sudden braking or lane changes.',
    'If visibility is near zero, pull well off the road, turn off lights and wait.' ] },
  { id: 'drought', match: /drought|water shortage/i, title: 'Drought', steps: [
    'Follow local water-use restrictions and fix leaks.',
    'Take extra care with anything that can start a fire — dry vegetation ignites easily.' ] },
];

const DEFAULT: Guidance = {
  id: 'general', title: 'Stay safe', steps: [
    'Follow instructions from your local authorities and emergency services.',
    'Keep your phone charged and have water, medicines and a torch within reach.',
    'Check on neighbours, especially older people or anyone who may need help.' ],
};

export function getGuidance(eventName: string): Guidance {
  const r = RULES.find(x => x.match.test(eventName));
  return r ? { id: r.id, title: r.title, steps: r.steps } : DEFAULT;
}

export const EMERGENCY_NUMBERS: { region: string; number: string; note?: string }[] = [
  { region: 'United States & Canada', number: '911' },
  { region: 'European Union', number: '112' },
  { region: 'United Kingdom', number: '999 or 112' },
  { region: 'India', number: '112', note: 'Also 108 (ambulance)' },
  { region: 'Australia', number: '000', note: 'Or 112 from a mobile' },
  { region: 'New Zealand', number: '111' },
  { region: 'Japan', number: '110 (police) · 119 (fire/ambulance)' },
  { region: 'Anywhere with a mobile signal', number: '112', note: 'Works on most networks worldwide' },
];

/** Always visible in Crisis Mode. Add a region by adding a row. */
export const HOTLINES: { region: string; numbers: { number: string; label: string }[] }[] = [
  { region: 'India', numbers: [{ number: '112', label: 'emergency' }, { number: '108', label: 'ambulance' }, { number: '1078', label: 'disaster' }] },
  { region: 'US / Canada', numbers: [{ number: '911', label: 'emergency' }] },
];
