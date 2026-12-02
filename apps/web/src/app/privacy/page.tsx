'use client';

import { LegalDoc } from '@/components/legal';

/**
 * Privacy policy — WORKING DRAFT written from what the platform actually does.
 * Must be reviewed by a lawyer before launch; company details come from packages/shared/src/company.ts.
 */
export default function Page() {
  return (
    <LegalDoc draft updated="30.11.2026" ro={{
      title: 'Politica de confidențialitate',
      intro: 'Aici explicăm ce date personale prelucrează UNRET, de ce, cât timp le păstrăm și ce drepturi ai, conform Regulamentului (UE) 2016/679 (GDPR) și Legii 190/2018.',
      sections: [
        { h: 'Cine suntem', p: ['Operatorul datelor este {legalName}, CUI {cui}, înregistrată la Registrul Comerțului cu nr. {tradeRegister}, cu sediul în {address} („UNRET”, „noi”). Pentru orice întrebare despre datele tale ne poți scrie la {privacyEmail}.'] },
        { h: 'Ce date prelucrăm', list: [
          'Cont: nume, email și/sau telefon, parola (doar în formă criptată ireversibil), limba, orașul, poza de profil.',
          'Cereri și lucrări: ce descrii, adresa sau zona, datele când ești disponibil, pozele atașate, ofertele, programările, modificările și confirmările.',
          'Mesaje: conversațiile din platformă, inclusiv fișierele trimise. Până la acceptarea unei oferte, numerele de telefon, adresele de email și linkurile de mesagerie din mesaje, cereri, oferte și profiluri sunt ascunse automat; nu păstrăm ce a fost ascuns, doar faptul că s-a încercat.',
          'Plăți: suma, metoda, stadiul plății. Datele cardului sunt introduse direct la procesatorul de plăți (Stripe) și nu ajung la noi. Pentru profesioniști: IBAN-ul, păstrat criptat.',
          'Profesioniști: profil public, servicii și prețuri, program, zona de lucru, portofoliu, documentele de verificare (identitate, firmă, calificări), recenziile primite.',
          'Locația profesionistului, doar dacă alege „Sunt pe drum” și acceptă să o trimită: este arătată clientului lucrării până la sosire și se șterge la sosire, la începerea sau anularea lucrării, cel târziu după 3 ore.',
          'Agenda de adrese a clientului (adresele salvate, ex. „Acasă”), doar ca să nu le scrie din nou.',
          'Fotografii înainte/după făcute de profesionist la lucrare: le văd ambele părți; apar pe profilul public al profesionistului doar cu acordul clientului (fără numele sau adresa lui), iar acordul poate fi retras oricând. Din toate fotografiile încărcate ștergem datele ascunse (locație GPS, modelul telefonului).',
          'Recenzii, raportări, dispute și conversațiile cu echipa de suport.',
          'Evaluări private ale clienților, date de profesioniști după o lucrare (stele, aspecte pozitive, probleme precum neprezentarea sau neplata). Clientul nu vede evaluările una câte una; alți profesioniști văd doar un rezumat (media de la cel puțin 3 evaluări, o problemă doar dacă au semnalat-o cel puțin 2 profesioniști diferiți). Rezumatul propriu apare în „Descarcă datele mele” și poate fi contestat la echipa UNRET.',
          'Date tehnice: adresa IP și jurnalul acțiunilor importante (pentru securitate), tipul dispozitivului, codul pentru notificări push, rapoartele de erori ale aplicației (ecranul, versiunea, mesajul de eroare).',
        ] },
        { h: 'De ce și pe ce temei', table: [['Scop', 'Temei legal (GDPR art. 6)'],
          ['Crearea contului, cereri, oferte, lucrări, mesaje, plăți, notificări despre lucrările tale', 'Executarea contractului — art. 6 alin. (1) lit. b)'],
          ['Facturare, evidență contabilă, răspuns la solicitările autorităților', 'Obligație legală — lit. c)'],
          ['Securitate, prevenirea fraudei, verificarea profesioniștilor, rezolvarea disputelor, repararea erorilor', 'Interes legitim — lit. f) (o platformă sigură și funcțională)'],
          ['Ordinea rezultatelor la căutare', 'Executarea contractului; criteriile sunt explicate pe pagina de căutare (relevanță, distanță, disponibilitate, seriozitate, rating; profesioniștii cu abonament plătit apar mai sus și sunt marcați „Promovat”)'],
          ['Emailuri de notificare', 'Contract; le poți opri din Setări (cu excepția celor esențiale, ex. plăți)'],
          ['Statistici sau marketing (în prezent nu folosim)', 'Doar cu acordul tău — lit. a)']] },
        { h: 'Cine mai vede datele', list: [
          'Cealaltă parte dintr-o lucrare: profesionistul vede cererea ta și datele necesare lucrării; tu vezi profilul public al profesionistului.',
          'Furnizori care lucrează pentru noi (persoane împuternicite), pe bază de contract: găzduirea serverelor [de completat], procesatorul de plăți Stripe, furnizorul de email [de completat], furnizorul de SMS [de completat], serviciile de notificări Expo, Apple și Google.',
          'Dacă folosești „Începe cu o poză”, pozele alese și nota ta sunt trimise la Anthropic (furnizorul modelului Claude) doar ca să propunem serviciul, titlul și descrierea cererii. Nu sunt folosite pentru antrenarea modelelor. [De verificat condițiile contractului cu Anthropic.]',
          'Autorități, doar când legea o cere.',
          'Nu vindem și nu închiriem datele tale.',
        ] },
        { h: 'Transferuri în afara UE', p: ['Unii furnizori (de ex. Stripe, Expo) pot prelucra date în SUA. În aceste cazuri folosim garanțiile prevăzute de GDPR: Cadrul UE-SUA privind confidențialitatea datelor sau clauzele contractuale standard ale Comisiei Europene. [De verificat pentru fiecare furnizor.]'] },
        { h: 'Cât timp păstrăm datele', list: [
          'Contul: cât timp este activ. Dacă îl ștergi, datele personale sunt anonimizate; păstrăm doar ce trebuie pentru celelalte părți și pentru obligațiile legale (de ex. lucrări, plăți, facturi — conform legislației contabile).',
          'Discuțiile cu suportul și dosarele de dispute: cât timp sunt necesare pentru reclamații și eventuale litigii. [Perioada exactă de stabilit cu avocatul.]',
          'Rapoartele de erori: 30 de zile.',
          'Linkurile de resetare a parolei: expiră după o oră (24 de ore dacă le trimite echipa) și pot fi folosite o singură dată.',
          'Codurile SMS pentru confirmarea telefonului: păstrate doar criptat ireversibil, expiră în 10 minute și sunt șterse după o zi.',
        ] },
        { h: 'Drepturile tale', list: [
          'Acces și portabilitate: din Setări → „Descarcă datele mele” primești imediat un fișier cu datele tale.',
          'Rectificare: îți poți modifica datele din cont oricând.',
          'Ștergere: din Setări → „Șterge contul”.',
          'Restricționare și opoziție (inclusiv la prelucrările bazate pe interes legitim).',
          'Retragerea acordului, oricând, fără a afecta ce s-a făcut înainte.',
          'Plângere la Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal (ANSPDCP), www.dataprotection.ro.',
          'Pentru orice cerere scrie-ne la {privacyEmail}; răspundem în cel mult o lună.',
        ] },
        { h: 'Securitate', p: ['Parolele sunt păstrate doar criptat ireversibil, IBAN-urile sunt criptate, conexiunile folosesc HTTPS, administratorii au acces doar la ce le trebuie, iar acțiunile importante sunt înregistrate într-un jurnal de audit. Citirea conversațiilor de către echipă se face doar pentru un caz concret și se înregistrează.'] },
        { h: 'Vârsta', p: ['Platforma se adresează persoanelor de peste 18 ani.'] },
        { h: 'Modificări', p: ['Dacă schimbăm această politică, publicăm noua versiune aici, iar pentru schimbările importante te anunțăm în aplicație sau prin email.'] },
      ],
    }} en={{
      title: 'Privacy policy',
      intro: 'This explains what personal data UNRET processes, why, how long we keep it and what your rights are, under Regulation (EU) 2016/679 (GDPR) and Romanian Law 190/2018.',
      sections: [
        { h: 'Who we are', p: ['The data controller is {legalName}, fiscal code {cui}, trade registry no. {tradeRegister}, registered office {address} ("UNRET", "we"). For any question about your data, write to {privacyEmail}.'] },
        { h: 'What data we process', list: [
          'Account: name, email and/or phone, password (only as an irreversible hash), language, city, profile photo.',
          'Requests and jobs: what you describe, the address or area, the dates you are available, attached photos, offers, appointments, changes and confirmations.',
          'Messages: conversations on the platform, including files sent. Until an offer is accepted, phone numbers, emails and messenger links in messages, requests, offers and profiles are hidden automatically; we do not keep what was hidden, only that it was tried.',
          'Payments: amount, method, payment status. Card details are entered directly with the payment processor (Stripe) and never reach us. For professionals: the IBAN, stored encrypted.',
          'Professionals: public profile, services and prices, working hours, work area, portfolio, verification documents (identity, company, qualifications), reviews received.',
          'The professional\'s location, only if they tap "On my way" and agree to share it: it is shown to that job\'s customer until arrival and deleted on arrival, when the job starts or is cancelled, and after 3 hours at the latest.',
          'The customer\'s address book (saved addresses such as "Home"), only so they do not have to type them again.',
          'Before/after photos the professional takes at a job: both parties see them; they appear on the professional\'s public profile only with the customer\'s permission (without their name or address), which can be withdrawn at any time. We remove hidden data (GPS location, phone model) from every uploaded photo.',
          'Reviews, reports, disputes and conversations with the support team.',
          'Private customer ratings given by professionals after a job (stars, positives, problems such as not showing up or not paying). Customers do not see single ratings; other professionals see only a summary (the average from at least 3 ratings, a problem only if at least 2 different professionals reported it). Your own summary is in "Download my data" and can be disputed with the UNRET team.',
          'Technical data: IP address and a log of important actions (for security), device type, push notification token, app error reports (screen, version, error message).',
        ] },
        { h: 'Why, and on what legal basis', table: [['Purpose', 'Legal basis (GDPR art. 6)'],
          ['Account, requests, offers, jobs, messages, payments, notifications about your jobs', 'Performance of a contract — art. 6(1)(b)'],
          ['Invoicing, accounting records, answering authorities', 'Legal obligation — (c)'],
          ['Security, fraud prevention, verifying professionals, resolving disputes, fixing errors', 'Legitimate interest — (f) (a safe, working platform)'],
          ['Order of search results', 'Contract; the criteria are explained on the search page (relevance, distance, availability, reliability, rating; professionals with a paid plan appear higher and are marked "Promoted")'],
          ['Notification emails', 'Contract; you can switch them off in Settings (except essential ones, e.g. payments)'],
          ['Statistics or marketing (not used at present)', 'Only with your consent — (a)']] },
        { h: 'Who else sees the data', list: [
          'The other party of a job: the professional sees your request and what the job needs; you see the professional’s public profile.',
          'Providers working for us (processors), under contract: server hosting [to complete], the payment processor Stripe, the email provider [to complete], the SMS provider [to complete], the Expo, Apple and Google notification services.',
          'If you use "Start with a photo", the photos you choose and your note are sent to Anthropic (the provider of the Claude model) only to suggest the service, title and description of your request. They are not used to train models. [To be checked against the contract terms with Anthropic.]',
          'Authorities, only when the law requires it.',
          'We do not sell or rent your data.',
        ] },
        { h: 'Transfers outside the EU', p: ['Some providers (e.g. Stripe, Expo) may process data in the USA. In those cases we rely on GDPR safeguards: the EU-US Data Privacy Framework or the European Commission’s standard contractual clauses. [To be checked for each provider.]'] },
        { h: 'How long we keep data', list: [
          'Your account: while it is active. If you delete it, personal data is anonymised; we keep only what the other parties and the law need (e.g. jobs, payments, invoices — under accounting law).',
          'Support conversations and dispute files: as long as needed for complaints and possible legal claims. [Exact period to be set with the lawyer.]',
          'Error reports: 30 days.',
          'Password reset links: expire after one hour (24 hours when sent by the team) and work only once.',
          'SMS codes for confirming a phone number: stored only as an irreversible hash, expire after 10 minutes and are deleted after a day.',
        ] },
        { h: 'Your rights', list: [
          'Access and portability: Settings → "Download my data" gives you a file with your data right away.',
          'Rectification: you can change your account data at any time.',
          'Erasure: Settings → "Delete account".',
          'Restriction and objection (including to processing based on legitimate interest).',
          'Withdrawing consent, at any time, without affecting what was done before.',
          'Complaint to the Romanian data protection authority (ANSPDCP), www.dataprotection.ro.',
          'For any request write to {privacyEmail}; we answer within one month.',
        ] },
        { h: 'Security', p: ['Passwords are stored only as irreversible hashes, IBANs are encrypted, connections use HTTPS, administrators can access only what their role needs, and important actions are recorded in an audit log. The team reads conversations only for a specific case, and every such read is logged.'] },
        { h: 'Age', p: ['The platform is for people over 18.'] },
        { h: 'Changes', p: ['If we change this policy we publish the new version here, and for important changes we tell you in the app or by email.'] },
      ],
    }} />
  );
}
