'use client';

import { LegalDoc } from '@/components/legal';
import { openConsent } from '@/components/consent';
import { Button } from '@/components/ui-exports';
import { useT } from '@/lib/i18n';

/** What UNRET stores in the browser and in the app, and why. Keep this list in sync with the code. */
export default function Page() {
  const { t } = useT();
  return (
    <>
      <LegalDoc updated="30.11.2026" ro={{
        title: 'Politica de cookie-uri și stocare',
        intro: 'UNRET nu folosește cookie-uri de publicitate sau de urmărire. Păstrăm în browser (sau în aplicație) doar câteva informații strict necesare ca platforma să funcționeze. Pentru acestea nu este nevoie de acordul tău (Legea 506/2004, art. 4 alin. (5)), dar îți spunem exact ce sunt.',
        sections: [
          { h: 'Ce stocăm pe site', table: [['Nume', 'Pentru ce', 'Tip', 'Cât timp'],
            ['unret_session', 'Te ține autentificat. Cookie protejat (HttpOnly): scripturile din pagină nu îl pot citi.', 'Necesar · cookie', 'Până te deconectezi (sesiunea expiră după 30 de zile)'],
            ['unret.signedIn', 'Ține minte că ești autentificat în acest browser (nu conține nicio cheie).', 'Necesar · localStorage', 'Până te deconectezi'],
            ['unret.locale', 'Limba aleasă (română / engleză).', 'Necesar · localStorage', 'Până o schimbi sau ștergi datele browserului'],
            ['unret.mode', 'Modul client / profesionist.', 'Necesar · localStorage', 'Până te deconectezi'],
            ['unret.consent', 'Ține minte că ai văzut acest anunț și alegerile tale.', 'Necesar · localStorage', '12 luni'],
            ['unret.ref', 'Codul de invitație cu care ai venit (doar dacă ai deschis un link de invitație), ca să îl folosim la înscriere.', 'Necesar · localStorage', '30 de zile sau până te înscrii']] },
          { h: 'În aplicația mobilă', p: ['Aplicația păstrează aceleași informații (sesiunea, limba, modul) în spațiul securizat al telefonului. Pentru notificări, telefonul primește un cod de notificare (push token) de la Apple sau Google, pe care îl salvăm la contul tău ca să îți putem trimite notificări. Îl ștergem când te deconectezi sau dezinstalezi aplicația.'] },
          { h: 'Ce nu folosim', list: ['cookie-uri de publicitate sau de rețele sociale', 'instrumente de urmărire de la terți (de ex. Google Analytics, Facebook Pixel)', 'vânzarea sau închirierea datelor tale'] },
          { h: 'Dacă vom adăuga instrumente opționale', p: ['Dacă vom folosi vreodată statistici sau alte instrumente care nu sunt strict necesare, le vom porni doar după ce îți dai acordul, iar butonul „Doar necesare” va fi la fel de ușor de ales ca „Accept tot”. Lista de mai sus va fi actualizată.'] },
          { h: 'Cum ștergi aceste date', p: ['Te poți deconecta oricând, iar datele de mai sus se pot șterge din setările browserului („Șterge datele site-ului”). Pentru datele din contul tău vezi Politica de confidențialitate.'] },
        ],
      }} en={{
        title: 'Cookie and storage policy',
        intro: 'UNRET does not use advertising or tracking cookies. We keep only a few strictly necessary items in your browser (or in the app) so the platform works. These need no consent (Romanian Law 506/2004, art. 4(5); EU ePrivacy Directive), but we tell you exactly what they are.',
        sections: [
          { h: 'What we store on the website', table: [['Name', 'What for', 'Type', 'How long'],
            ['unret_session', 'Keeps you signed in. A protected cookie (HttpOnly): scripts on the page cannot read it.', 'Necessary · cookie', 'Until you sign out (the session expires after 30 days)'],
            ['unret.signedIn', 'Remembers that you are signed in on this browser (holds no key).', 'Necessary · localStorage', 'Until you sign out'],
            ['unret.locale', 'The language you chose (Romanian / English).', 'Necessary · localStorage', 'Until you change it or clear browser data'],
            ['unret.mode', 'Customer / professional mode.', 'Necessary · localStorage', 'Until you sign out'],
            ['unret.consent', 'Remembers that you saw this notice and your choices.', 'Necessary · localStorage', '12 months'],
            ['unret.ref', 'The invitation code you arrived with (only if you opened an invitation link), so it can be used when you sign up.', 'Necessary · localStorage', '30 days or until you sign up']] },
          { h: 'In the mobile app', p: ['The app keeps the same items (session, language, mode) in the phone’s secure storage. For notifications, your phone receives a push token from Apple or Google, which we save on your account so we can send you notifications. We delete it when you sign out or uninstall the app.'] },
          { h: 'What we do not use', list: ['advertising or social media cookies', 'third-party tracking tools (e.g. Google Analytics, Facebook Pixel)', 'selling or renting your data'] },
          { h: 'If we add optional tools', p: ['If we ever use statistics or other tools that are not strictly necessary, we will switch them on only after you agree, and "Only necessary" will be as easy to choose as "Accept all". The list above will be updated.'] },
          { h: 'How to remove these items', p: ['You can sign out at any time, and the items above can be removed from your browser settings ("Clear site data"). For the data in your account, see the Privacy policy.'] },
        ],
      }} />
      <div className="mx-auto max-w-3xl px-4 pb-10 sm:px-6"><Button variant="outline" onClick={openConsent}>{t('Show the cookie notice again')}</Button></div>
    </>
  );
}
