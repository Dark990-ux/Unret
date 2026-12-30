'use client';

import { LegalDoc } from '@/components/legal';

/**
 * Terms of service — WORKING DRAFT written from what the platform actually does (free launch: customers pay
 * professionals directly). Must be reviewed by a lawyer; company details come from Administration → Site settings.
 */
export default function Page() {
  return (
    <LegalDoc draft updated="30.12.2026" ro={{
      title: 'Termeni și condiții',
      intro: 'Acești termeni se aplică tuturor celor care folosesc site-ul și aplicația UNRET. Folosind UNRET, ești de acord cu ei. Te rugăm să-i citești; i-am scris cât mai simplu.',
      sections: [
        { h: 'Cine suntem', p: ['UNRET este operat de {legalName}, CUI {cui}, nr. Registrul Comerțului {tradeRegister}, cu sediul în {address} („UNRET”, „noi”). Ne poți scrie la {email} sau din pagina Ajutor.'] },
        { h: 'Ce face UNRET', p: [
          'UNRET este o platformă online care pune în legătură clienți cu profesioniști și firme de servicii (de exemplu instalatori, electricieni, curățenie). Clienții publică cereri, profesioniștii trimit oferte, iar clientul alege.',
          'UNRET nu prestează serviciile și nu este parte în contractul dintre client și profesionist. Contractul pentru lucrare se încheie direct între ei, în momentul în care clientul acceptă o ofertă. Profesionistul răspunde pentru lucrarea făcută, pentru prețul cerut și pentru documentele fiscale (factură sau bon).',
          'În prezent UNRET este gratuit pentru clienți și pentru profesioniști: nu plătești abonament, comision sau taxă de înscriere.',
        ] },
        { h: 'Contul tău', list: [
          'Trebuie să ai cel puțin 18 ani și să dai date reale (nume, email sau telefon).',
          'Un cont aparține unei singure persoane. Nu îl împrumuta și păstrează parola secretă. UNRET nu îți va cere niciodată parola sau codul de verificare.',
          'Ne anunți imediat din pagina Ajutor dacă bănuiești că altcineva îți folosește contul.',
          'Îți poți șterge contul oricând din Setări → „Șterge contul”.',
        ] },
        { h: 'Cereri, oferte și lucrări', list: [
          'Cererea trebuie să descrie corect lucrarea. Pozele și detaliile ajută profesioniștii să facă o ofertă corectă.',
          'O ofertă arată prețul (fix sau estimat), ce include, avansul (dacă există) și durata. Prin acceptarea ei, clientul și profesionistul se angajează să respecte ce au stabilit.',
          'Orice schimbare (preț, dată, lucrări în plus) se propune și se acceptă în aplicație, ca să rămână scrisă pentru amândoi.',
          'Până la acceptarea unei oferte, telefoanele, adresele de email și linkurile din mesaje și profiluri sunt ascunse automat. Asta vă protejează pe amândoi.',
          'O lucrare poate fi anulată din aplicație, cu motivul ei. Anulările repetate sau neprezentarea pot scădea scorul de seriozitate al profesionistului.',
        ] },
        { h: 'Plăți', list: [
          'Clientul plătește direct profesionistului (numerar, card sau transfer bancar), cum au stabilit în ofertă. UNRET nu încasează bani, nu păstrează bani și nu ia comision.',
          'Profesionistul confirmă în aplicație când primește banii. Dacă plata nu este confirmată după terminarea lucrării, trimitem amândurora mementouri și echipa noastră poate verifica.',
          'Pentru că plata se face între voi, UNRET nu garantează plata și nu poate returna bani. Dacă nu vă înțelegeți, deschide o problemă din pagina lucrării (vezi „Probleme între client și profesionist”).',
          'Dacă vom introduce plăți prin UNRET, te anunțăm înainte și actualizăm acești termeni.',
        ] },
        { h: 'Ce trebuie să respecte profesioniștii', list: [
          'Să aibă dreptul legal de a presta serviciile oferite (de exemplu PFA, II, SRL), autorizațiile cerute de lege pentru meseria lor și să emită documentele fiscale cerute de lege.',
          'Profilul, prețurile, calificările și pozele din portofoliu trebuie să fie reale și ale lor.',
          'Documentele trimise pentru verificare trebuie să fie autentice. Insigna de verificare arată doar ce am verificat, la data verificării.',
          'Să răspundă la timp, să vină la programare și să facă lucrarea cum au promis.',
        ] },
        { h: 'Ce trebuie să respecte clienții', list: [
          'Să descrie corect lucrarea și să fie disponibili la data stabilită.',
          'Să plătească prețul stabilit, după ce lucrarea este făcută cum s-a convenit.',
          'Să lase recenzii sincere, doar despre lucrarea făcută.',
        ] },
        { h: 'Ce nu este permis', list: [
          'Servicii ilegale, periculoase sau care cer autorizații pe care profesionistul nu le are.',
          'Hărțuire, amenințări, discriminare, limbaj jignitor sau conținut sexual.',
          'Recenzii false, conturi false, cereri sau oferte false, spam.',
          'Încercarea de a ocoli siguranța platformei (de exemplu trimiterea datelor de contact în poze înainte de acceptarea ofertei).',
          'Folosirea datelor altor utilizatori în alt scop decât lucrarea voastră.',
          'Atacuri asupra platformei: viruși, accesarea automată în masă, încercarea de a intra în conturi străine.',
        ] },
        { h: 'Recenzii', p: ['Recenziile pot fi lăsate doar de clientul unei lucrări terminate prin UNRET, așa că fiecare recenzie vine de la cineva care a lucrat cu acel profesionist. Profesionistul poate răspunde public. Ascundem recenziile care încalcă regulile de mai sus (de exemplu jigniri, date personale, recenzii fără legătură cu lucrarea); nu ascundem o recenzie doar pentru că este negativă.'] },
        { h: 'Cum ordonăm rezultatele', p: ['La căutare și când trimitem cererile către profesioniști folosim: potrivirea cu serviciul cerut, distanța, disponibilitatea, seriozitatea (răspunsuri, prezență, anulări) și ratingul. Nimeni nu poate plăti ca să apară mai sus. Detalii pe pagina „Încredere și siguranță”.'] },
        { h: 'Raportări, moderare și suspendare', list: [
          'Orice cont, profil, cerere, mesaj sau recenzie poate fi raportat din aplicație. Analizăm raportările și îți spunem ce am hotărât.',
          'Dacă cineva încalcă acești termeni, putem ascunde conținutul, ascunde profilul din căutare sau suspenda contul. Îți spunem motivul, iar tu poți contesta hotărârea scriindu-ne din pagina Ajutor.',
          'În situații grave (fraudă, amenințări, pericol pentru alții) putem acționa imediat și putem anunța autoritățile.',
        ] },
        { h: 'Probleme între client și profesionist', p: [
          'Dacă ceva nu merge, scrieți-vă întâi în conversația lucrării. Dacă nu vă înțelegeți, deschide o problemă din pagina lucrării sau scrie-ne din pagina Ajutor: ne uităm la ce s-a stabilit în aplicație și încercăm să vă ajutăm să ajungeți la o soluție.',
          'UNRET nu este instanță și nu poate obliga pe nimeni să plătească sau să refacă o lucrare, dar putem suspenda conturile care nu respectă înțelegerile.',
          'Ca și consumator, ai toate drepturile prevăzute de lege față de profesionist. Te poți adresa Autorității Naționale pentru Protecția Consumatorilor (ANPC), inclusiv pentru soluționarea alternativă a litigiilor (SAL).',
        ] },
        { h: 'Răspunderea noastră', p: [
          'Facem tot ce putem ca UNRET să funcționeze bine și în siguranță, dar nu putem garanta că va funcționa fără întreruperi sau erori.',
          'Pentru că nu suntem parte în contractul pentru lucrare, nu răspundem pentru calitatea, prețul, siguranța sau legalitatea serviciilor prestate de profesioniști, nici pentru plățile dintre client și profesionist.',
          'Aceste limitări se aplică în măsura permisă de lege și nu îți restrâng drepturile de consumator. Răspundem întotdeauna pentru ce am făcut cu intenție sau din culpă gravă.',
        ] },
        { h: 'Versiunea beta', p: ['Cât timp vezi eticheta „Beta”, UNRET este în testare: unele funcții se pot schimba sau pot avea erori. Butonul „Părere” ne ajută să le reparăm repede. Ne pare rău pentru orice neplăcere și îți mulțumim că ne ajuți.'] },
        { h: 'Conținutul tău', p: ['Ce publici (texte, poze, recenzii) rămâne al tău. Ne dai dreptul să le arătăm în UNRET atât cât este nevoie ca platforma să funcționeze (de exemplu pozele din portofoliu pe profilul tău). Publică doar conținut care îți aparține sau pe care ai dreptul să-l folosești. Numele, logo-ul și designul UNRET sunt ale noastre.'] },
        { h: 'Date personale', p: ['Cum folosim datele tale este explicat în Politica de confidențialitate, iar cookie-urile în Politica de cookie-uri.'] },
        { h: 'Schimbări ale termenilor', p: ['Putem schimba acești termeni când platforma sau legea se schimbă. Te anunțăm cu cel puțin 15 zile înainte de schimbările importante, prin email sau în aplicație. Dacă nu ești de acord, îți poți șterge contul înainte ca schimbările să se aplice.'] },
        { h: 'Legea aplicabilă', p: ['Acești termeni sunt guvernați de legea română. Încercăm întâi să rezolvăm orice neînțelegere amiabil. Dacă nu reușim, sunt competente instanțele din România; ca și consumator, poți alege și instanța de la domiciliul tău.'] },
        { h: 'Contact', p: ['{legalName} · {address} · {email} · pagina Ajutor din site și aplicație.'] },
      ],
    }} en={{
      title: 'Terms of service',
      intro: 'These terms apply to everyone who uses the UNRET website and app. By using UNRET you agree to them. Please read them; we wrote them as simply as we could.',
      sections: [
        { h: 'Who we are', p: ['UNRET is run by {legalName}, fiscal code {cui}, trade register no. {tradeRegister}, registered office {address} ("UNRET", "we"). Write to us at {email} or from the Help page.'] },
        { h: 'What UNRET does', p: [
          'UNRET is an online platform that connects customers with professionals and service companies (for example plumbers, electricians, cleaning). Customers post requests, professionals send offers, and the customer chooses.',
          'UNRET does not provide the services and is not a party to the contract between customer and professional. The contract for the job is made directly between them when the customer accepts an offer. The professional is responsible for the work, the price asked and the tax documents (invoice or receipt).',
          'UNRET is currently free for customers and professionals: no subscription, commission or sign-up fee.',
        ] },
        { h: 'Your account', list: [
          'You must be at least 18 and give real details (name, email or phone).',
          'An account belongs to one person. Do not lend it, and keep your password secret. UNRET will never ask for your password or verification code.',
          'Tell us right away from the Help page if you think someone else is using your account.',
          'You can delete your account at any time in Settings → "Delete account".',
        ] },
        { h: 'Requests, offers and jobs', list: [
          'A request must describe the job correctly. Photos and details help professionals make a fair offer.',
          'An offer shows the price (fixed or estimated), what is included, any deposit and the duration. By accepting it, customer and professional commit to what they agreed.',
          'Any change (price, date, extra work) is proposed and accepted in the app, so it stays in writing for both.',
          'Until an offer is accepted, phone numbers, email addresses and links in messages and profiles are hidden automatically. This protects you both.',
          'A job can be cancelled in the app, with its reason. Repeated cancellations or no-shows can lower a professional’s reliability score.',
        ] },
        { h: 'Payments', list: [
          'The customer pays the professional directly (cash, card or bank transfer), as agreed in the offer. UNRET does not collect or hold money and takes no commission.',
          'The professional confirms in the app when the money arrives. If the payment is not confirmed after the job, we send both reminders and our team can check.',
          'Because payment is between you, UNRET does not guarantee payment and cannot refund money. If you cannot agree, open a problem from the job page (see "Problems between customer and professional").',
          'If we introduce payments through UNRET, we will tell you first and update these terms.',
        ] },
        { h: 'What professionals must respect', list: [
          'Be legally allowed to provide the services offered (for example as PFA, II, SRL), hold the authorisations their trade requires, and issue the tax documents the law requires.',
          'Their profile, prices, qualifications and portfolio photos must be real and their own.',
          'Documents sent for verification must be genuine. A verification badge shows only what we checked, on the date we checked it.',
          'Reply on time, come to appointments and do the work as promised.',
        ] },
        { h: 'What customers must respect', list: [
          'Describe the job correctly and be available on the agreed date.',
          'Pay the agreed price once the work is done as agreed.',
          'Leave honest reviews, only about the job done.',
        ] },
        { h: 'What is not allowed', list: [
          'Illegal or dangerous services, or services needing authorisations the professional does not have.',
          'Harassment, threats, discrimination, abusive language or sexual content.',
          'Fake reviews, fake accounts, fake requests or offers, spam.',
          'Getting around the platform’s safety (for example sending contact details in photos before an offer is accepted).',
          'Using other users’ data for anything other than your job together.',
          'Attacks on the platform: malware, automated mass access, trying to get into other people’s accounts.',
        ] },
        { h: 'Reviews', p: ['Reviews can only be left by the customer of a job completed through UNRET, so each review comes from someone who worked with that professional. The professional can reply publicly. We hide reviews that break the rules above (for example insults, personal data, reviews unrelated to the job); we do not hide a review just because it is negative.'] },
        { h: 'How we rank results', p: ['In search and when sending requests to professionals we use: match with the service asked, distance, availability, reliability (replies, showing up, cancellations) and rating. Nobody can pay to appear higher. Details on the "Trust & safety" page.'] },
        { h: 'Reports, moderation and suspension', list: [
          'Any account, profile, request, message or review can be reported in the app. We look at reports and tell you what we decided.',
          'If someone breaks these terms we may hide content, hide the profile from search or suspend the account. We tell you why, and you can appeal by writing to us from the Help page.',
          'In serious cases (fraud, threats, danger to others) we may act immediately and inform the authorities.',
        ] },
        { h: 'Problems between customer and professional', p: [
          'If something goes wrong, first write to each other in the job’s conversation. If you cannot agree, open a problem from the job page or write to us from the Help page: we look at what was agreed in the app and try to help you reach a solution.',
          'UNRET is not a court and cannot force anyone to pay or redo work, but we can suspend accounts that do not keep their agreements.',
          'As a consumer you keep all your legal rights towards the professional. You can turn to the National Authority for Consumer Protection (ANPC), including for alternative dispute resolution (SAL).',
        ] },
        { h: 'Our liability', p: [
          'We do our best for UNRET to work well and safely, but we cannot guarantee it will always work without interruptions or errors.',
          'Because we are not a party to the job contract, we are not responsible for the quality, price, safety or legality of services provided by professionals, nor for payments between customer and professional.',
          'These limits apply as far as the law allows and do not reduce your consumer rights. We are always responsible for what we did intentionally or through gross negligence.',
        ] },
        { h: 'The beta version', p: ['While you see the "Beta" label, UNRET is being tested: some features may change or have errors. The "Feedback" button helps us fix them quickly. We are sorry for any trouble and thank you for helping.'] },
        { h: 'Your content', p: ['What you publish (texts, photos, reviews) stays yours. You allow us to show it in UNRET as far as needed for the platform to work (for example your portfolio photos on your profile). Publish only content that is yours or that you have the right to use. The UNRET name, logo and design are ours.'] },
        { h: 'Personal data', p: ['How we use your data is explained in the Privacy policy, and cookies in the Cookie policy.'] },
        { h: 'Changes to these terms', p: ['We may change these terms when the platform or the law changes. We tell you at least 15 days before important changes, by email or in the app. If you disagree, you can delete your account before the changes apply.'] },
        { h: 'Applicable law', p: ['These terms are governed by Romanian law. We first try to settle any disagreement amicably. If that fails, the Romanian courts are competent; as a consumer you may also choose the court where you live.'] },
        { h: 'Contact', p: ['{legalName} · {address} · {email} · the Help page on the website and in the app.'] },
      ],
    }} />
  );
}
