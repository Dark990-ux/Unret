/**
 * Romanian versions of the texts the server writes (notifications: in-app, push and email).
 * The server keeps writing English; notifications are translated just before they are saved and sent, using the
 * recipient's language. {x} marks a part that changes (a name, a title, an amount); captured parts are themselves
 * translated when they match (e.g. "2 weeks", "the customer").
 * When you add a notification on the server, add its Romanian text here (a test checks every server text).
 */
export const SERVER_RO: [string, string][] = [
  // Requests and offers
  ['New request: {t}', 'Cerere nouă: {t}'],
  ['{a} · {n} km away', '{a} · la {n} km'],
  ["You reached today's limit of {n} new requests", 'Ai atins limita de azi: {n} cereri noi'],
  ['More customers are looking for your services today. Upgrade to {plan} to receive {what}.', 'Mai mulți clienți îți caută serviciile azi. Treci la {plan} ca să primești {what}.'],
  ['More customers are looking for your services today. New requests continue tomorrow.', 'Mai mulți clienți îți caută serviciile azi. Cererile noi continuă mâine.'],
  ['unlimited requests', 'cereri nelimitate'],
  ['up to {n} requests per day', 'până la {n} cereri pe zi'],
  ['{name} sent you a request', '{name} ți-a trimis o cerere'],
  ['New offer for "{t}"', 'Ofertă nouă pentru „{t}”'],
  ['An offer was updated', 'O ofertă a fost actualizată'],
  ['New price: {p} for "{t}"', 'Preț nou: {p} pentru „{t}”'],
  ['Your offer was accepted! 🎉', 'Oferta ta a fost acceptată! 🎉'],
  ['Offer not selected', 'Oferta nu a fost aleasă'],
  ['The customer chose another offer for "{t}".', 'Clientul a ales altă ofertă pentru „{t}”.'],
  ['Offer declined', 'Ofertă refuzată'],
  ['Your offer for "{t}" was declined. Reason: {r}', 'Oferta ta pentru „{t}” a fost refuzată. Motiv: {r}'],
  ['Your offer for "{t}" was declined.', 'Oferta ta pentru „{t}” a fost refuzată.'],
  ['Customer asked for changes', 'Clientul a cerut modificări'],
  ['Request cancelled', 'Cerere anulată'],
  ['The customer cancelled "{t}".', 'Clientul a anulat „{t}”.'],
  ['Your request was closed by UNRET support', 'Cererea ta a fost închisă de echipa UNRET'],
  // Bookings
  ['New booking: {s} 📅', 'Rezervare nouă: {s} 📅'],
  ["{name} booked {when} · {p} · {city}. Can't make it? You can decline it for free in the next 2 hours.", '{name} a rezervat {when} · {p} · {city}. Nu poți ajunge? O poți refuza gratuit în următoarele 2 ore.'],
  ["{name} can't take your booking", '{name} nu poate prelua rezervarea ta'],
  ['"{t}" is cancelled at no cost ({r}). Other professionals are available.', '„{t}” este anulată fără costuri ({r}). Sunt disponibili și alți profesioniști.'],
  ['"{t}" is cancelled at no cost. Other professionals are available.', '„{t}” este anulată fără costuri. Sunt disponibili și alți profesioniști.'],
  // Jobs
  ['Update: {t}', 'Noutăți: {t}'],
  ['Job update', 'Noutăți despre lucrare'],
  ['Work has started', 'Lucrarea a început'],
  ['Job completed', 'Lucrare finalizată'],
  ['Job completed — please leave a review', 'Lucrare finalizată — te rugăm să lași o recenzie'],
  ['The professional marked the job as finished. Please confirm, or open a dispute within {n} days.', 'Profesionistul a marcat lucrarea ca terminată. Te rugăm să confirmi sau să deschizi o dispută în {n} zile.'],
  ['The customer confirmed the job is finished. Please confirm completion.', 'Clientul a confirmat că lucrarea e terminată. Te rugăm să confirmi finalizarea.'],
  ['Job automatically marked as completed', 'Lucrarea a fost marcată automat ca finalizată'],
  ['Your proposed change was accepted', 'Modificarea propusă de tine a fost acceptată'],
  ['Your proposed change was declined', 'Modificarea propusă de tine a fost refuzată'],
  ['A job was assigned to you', 'Ți-a fost atribuită o lucrare'],
  ['Job cancelled', 'Lucrare anulată'],
  ['"{t}" was cancelled by the {who}. Reason: {r}', '„{t}” a fost anulată de {who}. Motiv: {r}'],
  ['customer', 'client'],
  ['professional', 'profesionist'],
  ['Change to your job proposed', 'Modificare propusă la lucrarea ta'],
  ['Proposed change: {x}. Your approval is required.', 'Modificare propusă: {x}. Este nevoie de acordul tău.'],
  ['price {a} → {b}', 'preț {a} → {b}'],
  ['price {a} → {b}, {rest}', 'preț {a} → {b}, {rest}'],
  ['scope', 'ce include lucrarea'],
  ['appointment time', 'ora programării'],
  ['scope, appointment time', 'ce include lucrarea, ora programării'],
  ['A dispute was opened', 'A fost deschisă o dispută'],
  ['A dispute was opened for "{t}". The UNRET team will review it.', 'A fost deschisă o dispută pentru „{t}”. Echipa UNRET o va analiza.'],
  ['Dispute resolved', 'Disputa a fost rezolvată'],
  ['Job cancelled by UNRET support', 'Lucrare anulată de echipa UNRET'],
  ['Job marked as completed by UNRET support', 'Lucrare marcată ca finalizată de echipa UNRET'],
  ['Appointment tomorrow', 'Programare mâine'],
  ['"{t}" at {when}', '„{t}” la {when}'],
  ['New {n}★ review', 'Recenzie nouă de {n}★'],
  ['For "{t}"', 'Pentru „{t}”'],
  // On my way
  ['{name} is on the way 🚗', '{name} e pe drum 🚗'],
  ['{name}: new arrival time', '{name}: oră nouă de sosire'],
  ['Arrives in about {n} min (around {at}) · "{t}"', 'Ajunge în aproximativ {n} min (pe la {at}) · „{t}”'],
  ['{name} has arrived 📍', '{name} a ajuns 📍'],
  // Before/after photos
  ['{name} would like to show photos of your job', '{name} ar vrea să arate fotografii de la lucrarea ta'],
  ['Only the before/after photos, as "{c}". Never your name or address. You decide.', 'Doar fotografiile înainte/după, cu titlul „{c}”. Niciodată numele sau adresa ta. Tu decizi.'],
  ['The customer allowed the photos ✓', 'Clientul a permis fotografiile ✓'],
  ['The customer prefers to keep the photos private', 'Clientul preferă ca fotografiile să rămână private'],
  ['"{t}": the before/after photos are on your profile.', '„{t}”: fotografiile înainte/după sunt pe profilul tău.'],
  ['"{t}": the before/after photos are on your profile once the job is completed.', '„{t}”: fotografiile înainte/după apar pe profilul tău după finalizarea lucrării.'],
  ['"{t}": the photos stay only on the job.', '„{t}”: fotografiile rămân doar la lucrare.'],
  // Reminders (bringing people back)
  ['An offer is waiting for "{t}"', 'O ofertă așteaptă pentru „{t}”'],
  ['{n} offers are waiting for "{t}"', '{n} oferte așteaptă pentru „{t}”'],
  ['Compare price, rating and start date side by side, then choose. The first offer is valid until {day}.', 'Compară prețul, nota și data de începere una lângă alta, apoi alege. Prima ofertă este valabilă până pe {day}.'],
  ['Offers for "{t}" expire tomorrow', 'Ofertele pentru „{t}” expiră mâine'],
  ['January', 'ianuarie'], ['February', 'februarie'], ['March', 'martie'], ['April', 'aprilie'], ['May', 'mai'], ['June', 'iunie'], ['July', 'iulie'], ['August', 'august'], ['September', 'septembrie'], ['October', 'octombrie'], ['November', 'noiembrie'], ['December', 'decembrie'],
  ['{n} {month}', '{n} {month}'],
  ['Choose one before they expire, or ask the professional to update the offer.', 'Alege una înainte să expire sau cere profesionistului să actualizeze oferta.'],
  ['How did {name} do?', 'Cum a lucrat {name}?'],
  ['Leave a review for "{t}". It takes a minute and helps other customers choose.', 'Lasă o recenzie pentru „{t}”. Durează un minut și îi ajută pe alți clienți să aleagă.'],
  ['Finish your request "{t}"', 'Finalizează cererea „{t}”'],
  ['It is saved as a draft. Post it and professionals near you will send you offers.', 'Este salvată ca ciornă. Public-o și profesioniștii din zona ta îți vor trimite oferte.'],
  ['You have a new request in your area', 'Ai o cerere nouă în zona ta'],
  ['You have {n} new requests in your area', 'Ai {n} cereri noi în zona ta'],
  ['{list}\nThe first professionals to reply are chosen more often.', '{list}\nPrimii profesioniști care răspund sunt aleși mai des.'],
  ['{list}\n…and {n} more.\nThe first professionals to reply are chosen more often.', '{list}\n…și încă {n}.\nPrimii profesioniști care răspund sunt aleși mai des.'],
  ['Finish your profile to start getting requests', 'Completează-ți profilul ca să începi să primești cereri'],
  ['Still missing: {x}. Customers only see complete profiles.', 'Mai lipsesc: {x}. Clienții văd doar profilurile complete.'],
  // Invite a colleague
  ['{name} joined with your invitation', '{name} s-a înscris cu invitația ta'],
  ['When they complete their first job on UNRET, you both get {n} days of Standard free.', 'Când finalizează prima lucrare pe UNRET, primiți amândoi {n} zile de Standard gratuit.'],
  ['🎁 {why}: a free month of Standard', '🎁 {why}: o lună de Standard gratuit'],
  ['Your first job is done', 'Prima ta lucrare e gata'],
  ['Your colleague completed their first job', 'Colegul tău a finalizat prima lucrare'],
  ['Your {plan} plan now lasts {n} days longer, free of charge.', 'Planul tău {plan} durează acum cu {n} zile mai mult, gratuit.'],
  ['You pay by card, so the free month is kept and starts when your current plan ends. Nothing extra is charged.', 'Plătești cu cardul, așa că luna gratuită este păstrată și începe când se termină planul actual. Nu se plătește nimic în plus.'],
  ['Standard is free for the next {n} days: more requests and shown higher in search. It ends on its own; nothing is charged.', 'Standard este gratuit în următoarele {n} zile: mai multe cereri și apari mai sus în căutare. Se încheie singur; nu se plătește nimic.'],
  ['🎁 Your free month of Standard has started', '🎁 Luna ta gratuită de Standard a început'],
  ['From your invitations. It lasts {n} days and ends on its own; nothing is charged.', 'Din invitațiile tale. Durează {n} zile și se încheie singură; nu se plătește nimic.'],
  // Book again
  ['Time to book {name} again?', 'Îl rezervi din nou pe {name}?'],
  ['It\'s been {ago} since "{t}". Book again in one tap.', 'Au trecut {ago} de la „{t}”. Rezervi din nou dintr-o atingere.'],
  ['a year', 'un an'],
  ['1 week', 'o săptămână'],
  ['{n} weeks', '{n} săptămâni'],
  ['1 month', 'o lună'],
  ['{n} months', '{n} luni'],
  // Availability alerts
  ['{name} is available', '{name} este disponibil'],
  ['{name} has free time from {day}. Send a request before the days are booked.', '{name} are timp liber de {day}. Trimite o cerere înainte să se ocupe zilele.'],
  // Messages
  ['New message from {name}', 'Mesaj nou de la {name}'],
  ['{n} new messages from {name}', '{n} mesaje noi de la {name}'],
  ['📎 Attachment', '📎 Fișier atașat'],
  ['🎤 Voice message', '🎤 Mesaj vocal'],
  // Payments
  ['Payment method changed', 'Metoda de plată s-a schimbat'],
  ['The customer will pay for "{t}" {how}.', 'Clientul va plăti pentru „{t}” {how}.'],
  ['by card / bank transfer', 'cu cardul / prin transfer bancar'],
  ['in cash', 'în numerar'],
  ['through UNRET', 'prin UNRET'],
  ['Please confirm the payment', 'Te rugăm să confirmi plata'],
  ['The customer says they paid {p} (deposit) for "{t}". Confirm in the app once you receive it.', 'Clientul spune că a plătit {p} (avans) pentru „{t}”. Confirmă în aplicație după ce primești banii.'],
  ['The customer says they paid {p} for "{t}". Confirm in the app once you receive it.', 'Clientul spune că a plătit {p} pentru „{t}”. Confirmă în aplicație după ce primești banii.'],
  ['Payment confirmed', 'Plată confirmată'],
  ['The professional confirmed receiving {p} for "{t}".', 'Profesionistul a confirmat că a primit {p} pentru „{t}”.'],
  ['Deposit received by UNRET', 'Avans primit de UNRET'],
  ['Payment received by UNRET', 'Plată primită de UNRET'],
  ['{p} deposit for "{t}" is held and released to the professional when the work starts.', 'Avansul de {p} pentru „{t}” este păstrat și trimis profesionistului când începe lucrarea.'],
  ['{p} for "{t}" is held safely and sent to the professional when the job is done.', '{p} pentru „{t}” sunt păstrați în siguranță și trimiși profesionistului când lucrarea e gata.'],
  ['The customer paid through UNRET', 'Clientul a plătit prin UNRET'],
  ['{p} for "{t}" is held by UNRET and sent to you when the job is completed.', '{p} pentru „{t}” sunt păstrați de UNRET și îți sunt trimiși când lucrarea e finalizată.'],
  ['Payouts are active', 'Plățile către tine sunt active'],
  ['Money customers pay through UNRET is now sent to your bank account.', 'Banii plătiți de clienți prin UNRET îți sunt trimiși acum în contul bancar.'],
  ['Set up payouts to receive your money', 'Configurează încasările ca să primești banii'],
  ['Add your IBAN to receive your money', 'Adaugă IBAN-ul ca să primești banii'],
  ['{p} for "{t}" is waiting for you. Finish setting up payouts (bank account and identity check with Stripe) to receive it.', '{p} pentru „{t}” te așteaptă. Termină configurarea încasărilor (cont bancar și verificarea identității la Stripe) ca să îi primești.'],
  ['{p} for "{t}" is waiting for you. Add your payout account (IBAN) to receive it.', '{p} pentru „{t}” te așteaptă. Adaugă contul (IBAN) ca să îi primești.'],
  ['The deposit was sent to your account', 'Avansul a fost trimis în contul tău'],
  ['Your payment was sent to your account', 'Plata a fost trimisă în contul tău'],
  ['Deposit released to the professional', 'Avansul a fost trimis profesionistului'],
  ['Payment released to the professional', 'Plata a fost trimisă profesionistului'],
  ['UNRET sent your deposit for "{t}" to the professional.', 'UNRET a trimis profesionistului avansul tău pentru „{t}”.'],
  ['UNRET sent your payment for "{t}" to the professional.', 'UNRET a trimis profesionistului plata ta pentru „{t}”.'],
  ['Payment refunded', 'Plată returnată'],
  ['{p} for "{t}" was returned to you.', '{p} pentru „{t}” ți-au fost returnați.'],
  // Plans
  ['You are now on {plan}', 'Acum ai planul {plan}'],
  ['Welcome to {plan}!', 'Bun venit în {plan}!'],
  ['Payment received. {rest}', 'Plată primită. {rest}'],
  ['Unlimited new requests.', 'Cereri noi nelimitate.'],
  ['Unlimited new requests, and customers see you higher in search.', 'Cereri noi nelimitate, iar clienții te văd mai sus în căutare.'],
  ['Up to {n} new requests per day.', 'Până la {n} cereri noi pe zi.'],
  ['Up to {n} new requests per day, and customers see you higher in search.', 'Până la {n} cereri noi pe zi, iar clienții te văd mai sus în căutare.'],
  ['Your {plan} plan has ended', 'Planul tău {plan} s-a încheiat'],
  ['You are back on the Free plan (up to 8 new requests per day). You can choose a plan again at any time.', 'Ai revenit la planul Gratuit (până la 8 cereri noi pe zi). Poți alege oricând din nou un plan.'],
  ['Payment for {plan} failed', 'Plata pentru {plan} nu a reușit'],
  ['We could not charge your card for this month. Please update your payment method; we will try again in a few days.', 'Nu am putut încasa plata pe luna aceasta. Te rugăm să actualizezi metoda de plată; încercăm din nou în câteva zile.'],
  ['UNRET gave you the {plan} plan', 'UNRET ți-a oferit planul {plan}'],
  ['Free of charge for {n} days. It ends automatically; nothing will be charged.', 'Gratuit timp de {n} zile. Se încheie automat; nu se plătește nimic.'],
  // Verification
  ['{what} approved ✓', '{what} aprobată ✓'],
  ['{what} not approved', '{what} neaprobată'],
  ['Identity verification', 'Verificarea identității'],
  ['Business verification', 'Verificarea firmei'],
  ['Qualification verification', 'Verificarea calificării'],
  ['Additional check', 'Verificarea suplimentară'],
  ['The badge is now shown on your profile.', 'Insigna apare acum pe profilul tău.'],
  // Support and account
  ['We received your message {ref}', 'Am primit mesajul tău {ref}'],
  ['The UNRET team will reply here, usually within one working day.', 'Echipa UNRET îți răspunde aici, de obicei în cel mult o zi lucrătoare.'],
  ['UNRET Support replied {ref}', 'Echipa UNRET a răspuns {ref}'],
  ['Your request {ref} was marked as solved', 'Solicitarea ta {ref} a fost marcată ca rezolvată'],
  ['{x}\n\nIf anything is still not right, just reply and the conversation opens again.', '{x}\n\nDacă ceva tot nu e în regulă, răspunde și conversația se redeschide.'],
  ['If anything is still not right, just reply and the conversation opens again.', 'Dacă ceva tot nu e în regulă, răspunde și conversația se redeschide.'],
  ['Two-factor login was turned off', 'Autentificarea în doi pași a fost dezactivată'],
  ['UNRET support turned off two-factor login on your account. You can turn it on again in Settings.', 'Echipa UNRET a dezactivat autentificarea în doi pași pe contul tău. O poți activa din nou din Setări.'],
  ['You are now an UNRET administrator', 'Acum ești administrator UNRET'],
  ['Role: {r}. Open the admin area from your account menu.', 'Rol: {r}. Deschide zona de administrare din meniul contului.'],
  // Staff (team members who use Romanian)
  ['New ticket {ref}', 'Solicitare nouă {ref}'],
  ['New URGENT ticket {ref}', 'Solicitare URGENTĂ nouă {ref}'],
  ['New contact message {ref}', 'Mesaj nou de contact {ref}'],
  ['{s} · from {name} (no account)', '{s} · de la {name} (fără cont)'],
  ['Reply on ticket {ref}', 'Răspuns la solicitarea {ref}'],
  ['Ticket {ref} solved by the person', 'Solicitarea {ref} a fost rezolvată de persoană'],
  ['Ticket {ref} was assigned to you', 'Solicitarea {ref} ți-a fost atribuită'],
  ['Update on {ref}', 'Noutăți la {ref}'],
  ['Automatic check {ref}: {s}', 'Verificare automată {ref}: {s}'],
  ['Opened by UNRET — needs someone from the team.', 'Deschisă de UNRET — are nevoie de cineva din echipă.'],
  ['New error ({w})', 'Eroare nouă ({w})'],
  ['An error came back ({w})', 'O eroare a reapărut ({w})'],
];

type Compiled = { re: RegExp; names: string[]; ro: string; literal: number };
let compiled: Compiled[] | null = null;
const exact = new Map<string, string>();

function compile() {
  if (compiled) return compiled;
  compiled = [];
  for (const [en, ro] of SERVER_RO) {
    if (!en.includes('{')) { exact.set(en, ro); continue; }
    const names: string[] = [];
    const src = en.split(/(\{[a-z]+\})/).map((part) => {
      const m = /^\{([a-z]+)\}$/.exec(part);
      // {n} is always a number; other parts can be any text.
      if (m) { names.push(m[1]); return m[1] === 'n' ? '(\\d+(?:[.,]\\d+)?)' : '([\\s\\S]+?)'; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    compiled.push({ re: new RegExp(`^${src}$`), names, ro, literal: en.replace(/\{[a-z]+\}/g, '').length });
  }
  // The most specific (longest fixed text) pattern wins.
  compiled.sort((a, b) => b.literal - a.literal);
  return compiled;
}

/** Romanian version of a server text, or the text itself when there is none (e.g. a person's own words). */
export function translateServerText(text: string, locale: string | null | undefined, depth = 0): string {
  if (!text || locale !== 'ro' || depth > 3) return text;
  const list = compile();
  const hit = exact.get(text);
  if (hit !== undefined) return hit;
  for (const c of list) {
    const m = c.re.exec(text);
    if (!m) continue;
    let out = c.ro;
    c.names.forEach((n, i) => {
      const v = translateServerText(m[i + 1], locale, depth + 1);
      // Romanian: "40 de cereri", "25 de km" — "de" after whole numbers from 20 up (but "5 cereri", "101 cereri").
      const de = n === 'n' && /^\d+$/.test(v) && (Number(v) % 100 === 0 || Number(v) % 100 >= 20);
      out = out.replace(new RegExp(`\\{${n}\\}(?= [a-zăâîșț])`, 'g'), de ? `${v} de` : v).split(`{${n}}`).join(v);
    });
    return out;
  }
  return text;
}
