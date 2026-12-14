# Feuille de route des fonctionnalités

État au 14 décembre 2026, après la revue du design et l'ajout du matériel et du cours d'essai.
Pour chaque idée : ce qui existe déjà, ce qui vient d'être ajouté et ce qui reste à faire, avec les points d'accroche dans le code.

## Déjà en place (vérifié dans le code)

| Fonction | Où |
|---|---|
| Facture mensuelle d'un client à partir des séances ou des présences pointées | `src/lib/billing.ts` (`contractLines`, modes FORFAIT / SEANCE / PRESENCE), lancée chaque jour par `runDaily` (étape 6) ; brouillons à vérifier dans Factures |
| Annulation d'une séance : inscrits prévenus (notification, e-mail en option, message dans le canal du cours), séance non facturée et non décomptée des cartes | `cancelSession` dans `src/app/gestion/groupes/actions.ts` |
| Remplaçant sur une séance | `setReplacement` (même fichier) : les inscrits sont maintenant prévenus |
| Agenda synchronisé (téléphone, Google, Outlook) | `src/app/api/agenda/[token]` et `public.ics` |
| Kit d'assemblée générale (convocation, pouvoir, émargement, rapport financier, trame de PV) | `src/app/api/ag/route.ts` : ajout du rapport d'activité et de l'inventaire du matériel |
| Chiffres pour les demandes de subvention (âges, communes, assiduité, bénévolat, événements) | Statistiques (`src/lib/stats.ts`) et export `src/app/api/export/stats` |
| Relances des factures en retard et des adhésions non finalisées | `runDaily`, étape 9 (réglage « relances automatiques ») |

## Ajouté dans cette version

- **Cours d'essai réservable en ligne** : `/essai` (lien depuis l'accueil, le planning de la semaine, la page d'adhésion et le QR code du forum).
  - Crée la fiche contact sans adhésion, l'inscription « essai » au cours et la réponse « je viens ».
  - Prévient le bureau et l'intervenant, et envoie une confirmation.
- **Suivi automatique** (`runDaily`, étape 9 bis ; chaque message ne part qu'une fois) :
  - le lendemain d'un essai sans adhésion, une invitation à adhérer ;
  - la carte de séances à une séance, puis terminée ;
  - le certificat ou l'attestation de santé qui expire dans le mois ;
  - les contacts du forum, 15 jours après, s'ils n'ont pas adhéré ;
  - le matériel prêté non rendu à la date prévue (rappel au bureau).
- **Matériel** : `/gestion/materiel`.
  - Inventaire, lieu de rangement, attribution totale ou partielle d'un lot (le lot est scindé), prêts avec date de retour.
  - Retour, avec regroupement automatique dans le lot rangé identique.
  - Réparation, réforme et historique.
  - La dépense d'achat peut être passée en comptabilité (compte 606).
  - Les intervenants voient « Mon matériel ».

## Préparé, à construire ensuite

| Idée | Point d'accroche | Ce qu'il manque |
|---|---|---|
| Paiement de la carte de séances en ligne et rechargement depuis l'espace adhérent | `addCard` (`src/app/gestion/adhesions/actions.ts`) ajoute déjà la carte à l'adhésion ; `createCheckout` (`src/lib/helloasso.ts`) gère le paiement | un bouton « Reprendre une carte » dans `src/app/espace/page.tsx` qui appelle `addCard` puis `createCheckout` sur le reste à payer |
| Sondage ou vote en ligne | les canaux de messages (`Channel`, `Message`) et les notifications existent | un modèle `Poll` / `PollVote` relié à un canal, et l'affichage dans `ChannelView` |
| Place libérée sur un cours complet, prévenir la liste d'attente | les réponses « absent » (`Rsvp` NON) et les inscriptions `ATTENTE` existent | à la réponse NON sur un cours complet, notifier la première personne en attente pour cette séance (`src/app/espace/actions.ts`) |
| Dossier de subvention prérempli (CERFA 12156) | `src/lib/cerfa.ts` remplit déjà des CERFA ; `seasonStats` fournit les chiffres | un modèle de CERFA 12156 et le mapping des champs |
| Lien du matériel avec les cours | `Equipment.facilityId` | indiquer sur la fiche de séance le matériel à apporter |

## Hors du code

- **Visuels Adobe Express** pour le flyer et l'affiche du forum : le connecteur Adobe est disponible, mais il faut l'accord du bureau pour envoyer le contenu (nom, cours, tarifs, contacts). Les PDF générés par l'application restent la référence.
- **NotebookLM / Gemini** : pas d'intégration possible depuis l'application ; à utiliser à part si besoin.
