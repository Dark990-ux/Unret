/**
 * Search pages ("Electrician în Cluj-Napoca"): the words people type into Google for each service, the address
 * of each page, and city addresses. Services not listed here use their Romanian name.
 */
export type SeoService = { url: string; title: string; plural: string };

/** category slug → page address, heading ("Electrician") and plural ("electricieni"). */
export const SEO_SERVICES: Record<string, SeoService> = {
  electrical: { url: 'electrician', title: 'Electrician', plural: 'electricieni' },
  plumbing: { url: 'instalator', title: 'Instalator', plural: 'instalatori' },
  'heating-cooling': { url: 'centrale-si-aer-conditionat', title: 'Service centrale și aer condiționat', plural: 'tehnicieni' },
  painting: { url: 'zugrav', title: 'Zugrav', plural: 'zugravi' },
  carpentry: { url: 'tamplar', title: 'Tâmplar', plural: 'tâmplari' },
  cleaning: { url: 'firma-curatenie', title: 'Firmă de curățenie', plural: 'firme și persoane de curățenie' },
  gardening: { url: 'gradinar', title: 'Grădinar', plural: 'grădinari' },
  renovations: { url: 'renovari', title: 'Renovări', plural: 'echipe de renovări' },
  locksmith: { url: 'lacatus', title: 'Lăcătuș', plural: 'lăcătuși' },
  handyman: { url: 'mester-reparatii', title: 'Meșter pentru mici reparații', plural: 'meșteri' },
  'furniture-assembly': { url: 'montaj-mobila', title: 'Montaj mobilă', plural: 'montatori de mobilă' },
  tiling: { url: 'faiantar', title: 'Faianțar', plural: 'faianțari' },
  flooring: { url: 'parchetar', title: 'Parchetar', plural: 'parchetari' },
  drywall: { url: 'rigipsar', title: 'Rigips și tencuieli', plural: 'meseriași' },
  roofing: { url: 'acoperisuri', title: 'Acoperișuri', plural: 'echipe de acoperișuri' },
  'windows-doors': { url: 'montaj-termopane', title: 'Montaj termopane și uși', plural: 'montatori' },
  'gas-installations': { url: 'instalatii-gaze', title: 'Instalații de gaze', plural: 'instalatori autorizați' },
  'appliance-repair': { url: 'reparatii-electrocasnice', title: 'Reparații electrocasnice', plural: 'tehnicieni' },
  'pest-control': { url: 'deratizare-dezinsectie', title: 'Deratizare și dezinsecție', plural: 'firme' },
  moving: { url: 'firma-mutari', title: 'Firmă de mutări', plural: 'firme de mutări' },
  'mechanical-repairs': { url: 'mecanic-auto', title: 'Mecanic auto', plural: 'mecanici auto' },
  'vehicle-detailing': { url: 'detailing-auto', title: 'Detailing auto', plural: 'specialiști' },
  'tire-services': { url: 'vulcanizare', title: 'Vulcanizare', plural: 'vulcanizări' },
  'car-ac': { url: 'freon-aer-conditionat-auto', title: 'Climatizare auto', plural: 'service-uri' },
  towing: { url: 'tractari-auto', title: 'Tractări auto', plural: 'firme de tractări' },
  'private-tutoring': { url: 'meditatii', title: 'Meditații', plural: 'profesori' },
  languages: { url: 'profesor-limbi-straine', title: 'Profesor de limbi străine', plural: 'profesori' },
  'music-lessons': { url: 'lectii-muzica', title: 'Lecții de muzică', plural: 'profesori' },
  'driving-lessons': { url: 'scoala-de-soferi', title: 'Școală de șoferi', plural: 'instructori' },
  'computer-repair': { url: 'reparatii-calculatoare', title: 'Reparații calculatoare', plural: 'tehnicieni' },
  'phone-repair': { url: 'reparatii-telefoane', title: 'Reparații telefoane', plural: 'service-uri' },
  'tv-installation': { url: 'montaj-tv-antene', title: 'Montaj TV și antene', plural: 'montatori' },
  'cctv-alarms': { url: 'montaj-camere-supraveghere', title: 'Montaj camere de supraveghere', plural: 'instalatori' },
  'web-design': { url: 'creare-site', title: 'Creare site web', plural: 'web designeri' },
  accounting: { url: 'contabil', title: 'Contabil', plural: 'contabili' },
  photography: { url: 'fotograf', title: 'Fotograf', plural: 'fotografi' },
  videography: { url: 'filmare-evenimente', title: 'Filmare evenimente', plural: 'videografi' },
  babysitting: { url: 'bona', title: 'Bonă', plural: 'bone' },
  'elderly-care': { url: 'ingrijire-batrani', title: 'Îngrijire bătrâni', plural: 'îngrijitori' },
  'pet-care': { url: 'pet-sitter', title: 'Pet sitter și plimbat câini', plural: 'pet sitteri' },
  hairdressing: { url: 'coafor-la-domiciliu', title: 'Coafor la domiciliu', plural: 'coafeze' },
  makeup: { url: 'makeup-artist', title: 'Makeup artist', plural: 'makeup artiști' },
  massage: { url: 'masaj-la-domiciliu', title: 'Masaj la domiciliu', plural: 'maseuri' },
  'dj-music': { url: 'dj-evenimente', title: 'DJ pentru evenimente', plural: 'DJ' },
  catering: { url: 'catering', title: 'Catering', plural: 'firme de catering' },
  tailoring: { url: 'croitorie', title: 'Croitorie și retușuri', plural: 'croitori' },
  'fitness-coaching': { url: 'antrenor-personal', title: 'Antrenor personal', plural: 'antrenori' },
  translations: { url: 'traducator', title: 'Traducător', plural: 'traducători' },
};

/** "Cluj-Napoca" → "cluj-napoca", "București" → "bucuresti". */
export const seoSlug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The page address and wording for a service (Romanian name when it has no special entry). */
export function seoService(categorySlug: string, roName: string): SeoService {
  return SEO_SERVICES[categorySlug] ?? { url: seoSlug(roName), title: roName, plural: 'profesioniști' };
}
