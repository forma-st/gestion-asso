# Envoi des documents officiels — conception (à valider avant code)

Le bureau envoie un document du registre (convocation d'AG, PV, rapports) à une liste d'adhérents, avec une **preuve d'envoi** pour le dossier d'AG.
Choix validés : **PDF joint + lien personnel**, destinataires par défaut **à jour de cotisation** (modifiable avant l'envoi).

## 1. Fonctionnement
- Action réservée au bureau, déclenchée à la main depuis le Secrétariat. Jamais d'envoi automatique sans clic.
- L'action crée la campagne puis envoie un premier lot ; la tâche quotidienne (7 h) envoie la suite ; bouton « Envoyer la suite ».
- Cadence : un e-mail toutes les 600 ms (limite Resend 2/s). Quota gratuit Resend : **100 e-mails/jour**, partagé avec factures et relances → réserve de 20 par jour (`MAIL_DAILY_LIMIT`, réglable).

## 2. Données (nouvelles tables uniquement, sans risque au déploiement)
- **DocumentSend** : document (et instantané du titre + du PDF envoyé, pour que la preuve survive à une suppression), public visé, objet, message, auteur, statut EN_COURS / TERMINE, `requestId` unique (anti double-clic).
- **DocumentSendRecipient** : nom et e-mail au moment de l'envoi, statut A_ENVOYER / EN_COURS / ENVOYE / ERREUR / SANS_EMAIL, tentatives, date d'envoi, identifiant Resend, erreur, jeton du lien personnel, date d'ouverture.
- Règles : une personne une seule fois par envoi ; un envoi lancé n'est jamais modifié (on renvoie = nouvel envoi) ; une même adresse partagée par deux adhérents ne reçoit qu'un e-mail.

## 3. Ce qui peut mal tourner
| Cas | Traitement |
|---|---|
| E-mail non configuré (mode simulation) | Envoi refusé : une preuve doit être réelle |
| Double clic, onglet fermé | `requestId` unique → on retombe sur l'envoi existant, qui reprend |
| Quota du jour atteint | « N restants, reprise demain 7 h » |
| Resend 429 / panne | Lot arrêté, lignes remises à envoyer, 3 tentatives max |
| Adresse refusée (4xx) | Erreur définitive ; corriger la fiche puis « Relancer les erreurs » |
| Fonction coupée en plein envoi | Lignes « en cours » depuis plus de 10 min remises à envoyer ; clé d'idempotence Resend (24 h) évite le doublon |
| Adhérent sans e-mail | Liste imprimable « à remettre en main propre / par courrier » |
| PDF trop lourd (> 7 Mo) | Avertissement, envoi avec lien seul |
| Mauvais public | Compteur et cases à cocher avant de confirmer |

## 4. Droits
- Toutes les actions : `requireAdmin()`. PDF de preuve : bureau uniquement.
- Lien personnel `/d/[jeton]` (jeton de 192 bits) : sert uniquement ce document à ce destinataire, sans exposer l'adresse du fichier, non indexé.
- Un e-mail par personne, jamais de copie visible.

## 5. Doublons et reprises
- Chaque ligne est « réservée » atomiquement avant l'envoi : deux exécutions simultanées n'envoient jamais deux fois.
- En-tête `Idempotency-Key` = identifiant de la ligne destinataire.

## 6. Suivi
- Écran par envoi : envoyés / erreurs / sans e-mail / restants, boutons « Relancer les erreurs » et « Envoyer la suite ».
- **PDF de preuve** : document, auteur, date, objet, message, tableau nom / e-mail / statut / date / identifiant Resend / ouvert.
- Alerte au tableau de bord tant qu'un envoi n'est pas terminé ; une notification par jour au bureau.

## Étapes de réalisation (ajouts ciblés)
1. Schéma : les deux tables + relations inverses, `prisma db push`.
2. `mail.ts` : option `idempotencyKey`, retour de l'identifiant Resend (les 14 appels existants inchangés).
3. Nouveau `lib/documentSend.ts` : public par défaut, création, envoi d'un lot, reprise quotidienne, budget du jour.
4. `secretariat/envoi/actions.ts` et page `secretariat/envoi/[id]`.
5. Routes `api/envoi/[id]/preuve` (PDF) et `d/[jeton]` (lien personnel).
6. Secrétariat : bouton « Envoyer » sur chaque document généré, carte « Envois récents ».
7. Tâche quotidienne : reprise des envois (isolée comme les autres étapes) + alerte.

## Points ouverts
- Vos statuts exigent-ils une convocation par courrier postal ? L'e-mail + lien est une preuve d'envoi, pas un recommandé : la liste « sans e-mail » imprimable couvre le courrier.
- Convocation réservée aux votants de 16 ans et plus ? Par défaut : tous les adhérents à jour, modifiable.
- Le domaine d'envoi doit être vérifié dans Resend avant le premier vrai envoi (actuellement en mode test).
