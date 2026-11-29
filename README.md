# Gestion d'association (yoga et clubs sportifs)

Application web pour une association loi 1901 : back-office du bureau, espace des intervenants, espace adhérent sur téléphone et mini-site public avec adhésion en ligne.

## Fonctionnalités

| Domaine | Ce qui est couvert |
|---|---|
| **Adhérents** | Fiches (coordonnées, urgence, responsable légal, foyer, santé, droit à l'image, RGPD), import / export CSV, filtres « à relancer » et « certificat manquant », archivage, effacement RGPD |
| **Adhésions** | Saisons, tarifs (adhésion, cotisation, réduit, carte), remise famille, adhésion en ligne, préinscriptions et campagne de réinscription avec un lien personnel, relances |
| **Paiements** | Espèces, chèque (1 à 10 fois avec échéances), virement, ANCV, Pass'Sport (suivi du remboursement via Le Compte Asso), HelloAsso. Bordereau de remise en banque, attestations PDF |
| **Cours** | Créneaux hebdomadaires, séances générées pour toute la saison hors vacances, capacité, liste d'attente, essais, annulation avec prévenance, remplacements, feuille d'émargement PDF |
| **Présences** | Pointage sur téléphone **hors ligne** (synchronisé au retour du réseau), assiduité par adhérent, réponses « je viens / absent(e) » des adhérents |
| **Installations** | Salles, accès, contacts, conventions de mise à disposition (document, redevance, rappels avant échéance) |
| **Messagerie** | Un fil par cours (membres synchronisés automatiquement), groupes sur mesure, fil d'annonces, réponse oui / non au prochain cours dans le fil, notifications et e-mail |
| **Événements** | Téléthon, stages, AG : inscriptions publiques, bénévoles, recettes et dépenses, paiement en ligne |
| **Documents** | Registre classé (statuts, AG, assurance…), visibilité (bureau, intervenants, adhérents, public), échéances, liste de conformité, kit AG en PDF (convocation, pouvoir, émargement, rapport financier, trame de PV) |
| **Comptabilité** | Trésorerie au plan comptable associatif, écritures automatiques des règlements, import du relevé bancaire CSV avec rapprochement, compte de résultat, export pour l'expert-comptable |
| **Factures** | Devis, factures et avoirs avec numérotation continue et mentions légales ; fichier clients (SIREN, Chorus Pro) ; **facture électronique Factur-X (CII, profil EN 16931)** intégrée au PDF et téléchargeable en XML ; suivi du dépôt Chorus Pro / plateforme agréée ; seuil des recettes lucratives |
| **Facturation mensuelle** | Un cours régulier facturé chaque mois automatiquement (au client ou à l'adhérent) : par séance tenue, par présence ou au forfait ; envoi par e-mail ; jamais deux fois le même mois |
| **Banque** | Prélèvements SEPA (mandats, fichier pain.008.001.08, FRST/RCUR, prénotification, rejets), virements groupés (pain.001.001.09), import CSV / OFX / camt.053 avec rapprochement des factures et des remises, synchronisation Qonto par API |
| **Agenda** | Onglet Agenda de l'adhérent, abonnement personnel (.ics : téléphone, Google, Outlook), agenda public, événements internes au bureau |
| **Pilotage** | Statistiques de saison (âges, communes, fidélité, assiduité), budget prévisionnel / réalisé, bénévolat valorisé, export FEC, relances automatiques |
| **Reçus fiscaux** | Cerfa 11580, dons et abandons de frais, envoi par e-mail, total annuel à déclarer |
| **Site public** | Accueil, cours, tarifs, agenda, actualités, pages libres, adhésion en ligne. Couleurs et textes réglables |
| **Comptes** | Bureau (administrateur), intervenant (ses cours seulement), adhérent (son espace). Invitations par e-mail, 2FA, limitation des tentatives |

## Démarrage local

```bash
npm install
cp .env.example .env    # DATABASE_URL, SESSION_SECRET, APP_URL
npx prisma db push
npm run db:seed         # données de démonstration
npm run dev
```

Comptes de démonstration :

| Rôle | E-mail | Mot de passe |
|---|---|---|
| Bureau | admin@exemple.fr | admin1234 |
| Intervenante | prof@exemple.fr | yoga12345 |
| Adhérente | julie.martin@exemple.fr | client1234 |

## Mise en ligne (Vercel + Neon)

1. Importer le dépôt dans Vercel (région `fra1`) et ajouter une base **Neon** (Storage), puis un **Blob Store** (documents et certificats).
2. Variables d'environnement :

   | Variable | Rôle |
   |---|---|
   | `SESSION_SECRET` | Chaîne aléatoire, 32 caractères minimum |
   | `APP_URL` | Adresse du site |
   | `CRON_SECRET` | Protège les tâches quotidiennes |
   | `RESEND_API_KEY` et `MAIL_FROM` | Envoi des e-mails |
   | `HELLOASSO_CLIENT_ID` et `HELLOASSO_CLIENT_SECRET` | Paiement en ligne (`HELLOASSO_SANDBOX=1` pour tester) |
   | `QONTO_LOGIN` et `QONTO_SECRET_KEY` | Facultatif : synchronisation du compte Qonto (`QONTO_IBAN` si plusieurs comptes) |
3. Premier accès : `/installation` crée le compte du président.
4. HelloAsso : dans le back-office HelloAsso (Mon compte › Intégrations et API), récupérer les identifiants API et déclarer l'URL de notification `https://votre-site/api/helloasso/webhook`. Renseigner ensuite l'identifiant de l'association dans Réglages.

## Intégrations

- **HelloAsso** : paiements des adhésions et des événements, vérifiés auprès de l'API avant d'être enregistrés.
- **Le Compte Asso** : pas d'API publique. La fiche se remplit depuis le RNA / SIREN (API ouverte), et l'appli prépare ce qu'on y déclare (Pass'Sport, changements de dirigeants).
- **Banque** : import du relevé (CSV, OFX, camt.053) avec toutes les banques ; API Qonto ; fichiers SEPA (prélèvements, virements) à déposer dans la banque en ligne. L'ICS (identifiant créancier SEPA) se demande à la banque.
- **Facture électronique** : XML Factur-X / CII EN 16931 prêt pour une plateforme agréée ; dépôt Chorus Pro (collectivités) guidé.

Voir aussi [docs/ANALYSE.md](docs/ANALYSE.md) : comparaison avec les logiciels du marché et feuille de route.
