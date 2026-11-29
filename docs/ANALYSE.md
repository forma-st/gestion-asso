# Analyse de l'application, du point de vue d'un gestionnaire d'association

*État au 29 novembre 2026. Prix et fonctionnalités des autres logiciels : indicatifs, à vérifier chez chaque éditeur.*

## 1. Les besoins d'une petite association sportive

Une association de yoga de 30 à 300 adhérents, gérée par des bénévoles, passe l'essentiel de son temps administratif sur sept postes :

1. **Encaisser** les cotisations (chèques en plusieurs fois, Pass'Sport, ANCV, de plus en plus de paiements mensuels) et **relancer** les retardataires.
2. **Organiser** les cours : planning, salles, annulations, remplacements, présences.
3. **Communiquer** avec les adhérents (groupes, annonces, agenda).
4. **Tenir les comptes** : recettes, dépenses, rapprochement bancaire, budget, comptes annuels pour l'AG.
5. **Facturer** les prestations : cours donnés pour la mairie, un centre social ou une entreprise.
6. **Justifier** l'activité : statistiques pour la mairie et les subventions, bénévolat valorisé, rapport d'activité.
7. **Rester en règle** : AG, assurances, conventions de salles, RGPD, santé, reçus fiscaux, et désormais **facture électronique**.

## 2. Panorama des solutions existantes

| Solution | Coût indicatif (2026) | Points forts | Limites pour une asso de yoga |
|---|---|---|---|
| **HelloAsso** | gratuit (pourboire volontaire du payeur) | adhésions, billetterie, dons, paiement en plusieurs fois, reçus fiscaux | pas de compta, pas de planning de cours ni de présences |
| **AssoConnect** | ≈ 14 à 45 €/mois selon le nombre de contacts | suite complète : CRM, paiements, compta en partie double, emailing, site | coût qui grimpe avec les effectifs, peu adapté aux séances hebdomadaires |
| **Pep's Up** | 120 à 420 €/an (+ module compta) | adhérents, communication, site, AG | pas d'API, reporting simple |
| **Kananas** | gratuit jusqu'à 50 adhérents, puis ≈ 10 €/mois | cotisations, relances, emailing | peu de gestion de cours |
| **SportEasy** | ≈ 0,45 €/membre/mois | convocations, présences, licences | pensé pour les sports collectifs |
| **Yapla** | 0 € puis ≈ 24 €/mois + commission | adhésions, site, événements | compta d'engagement en offre haute |
| **Basicompta** | ≈ 65 à 90 €/an | compta recettes-dépenses simple | compta seule |

**Ce que l'application fait mieux que la plupart de ces solutions :**
- le **cours régulier comme objet central** : séances générées hors vacances, annulations prévenues, remplaçants, liste d'attente ;
- le **pointage hors ligne** et les réponses « je viens / absent(e) » ;
- la **facturation mensuelle calculée sur les séances réellement tenues** ;
- un coût limité à l'hébergement (Vercel + Neon : offres gratuites suffisantes à cette taille).

## 3. Ce qui a été ajouté dans cette version

### Facturation mensuelle automatique (cours réguliers)
- **Contrats de facturation** pour un client (mairie, centre social, entreprise) ou pour un adhérent qui paie au mois.
- **Trois modes de calcul :**
  - **par séance tenue** : les séances annulées ne sont pas facturées et sont mentionnées sur la facture ;
  - **par présence pointée** ;
  - **au forfait**.
- **Chaque matin, la tâche quotidienne facture le mois écoulé**, le jour choisi pour chaque contrat.
  - La facture est émise automatiquement, ou laissée en brouillon à valider.
  - Elle peut partir par e-mail avec son PDF.
  - Il n'y a jamais deux factures pour le même mois.
- **Aperçu du mois** et bouton « facturer maintenant » pour un mois passé.

### Agenda partageable
- **Onglet « Agenda »** dans l'espace adhérent, avec un **lien d'abonnement personnel** (iPhone, Android, Google Agenda, Outlook) mis à jour automatiquement : annulations, remplacements, événements.
- **Agenda public** (.ics) des cours et événements publics, pour le site de la mairie ou les réseaux.
- **Réglages :**
  - les adhérents voient leurs cours ou tous les cours ;
  - un événement peut être interne au bureau (invisible des adhérents).

### Préparation de la facture électronique (réforme 2026-2027)
- **Factur-X / CII au profil EN 16931** : chaque facture émise contient son XML (joint au PDF sous le nom `factur-x.xml`, avec les métadonnées XMP). Le XML seul est téléchargeable pour un dépôt sur une plateforme agréée.
- **Nouvelles mentions obligatoires** :
  - SIREN du client ;
  - nature de l'opération (prestation de services) ;
  - adresse de la prestation si elle est différente ;
  - n° d'engagement.
- **Chorus Pro** pour les collectivités :
  - SIRET destinataire, code service et n° d'engagement sur la fiche client ;
  - marche à suivre affichée sur la facture ;
  - suivi du dépôt.
- **Régime TVA paramétrable** :
  - non assujettie : catégorie O, `VATEX-EU-O` ;
  - assujettie exonérée : catégorie E, code VATEX au choix.
- **Contrôles bloquants** avant envoi : SIREN, adresse, SIRET de la collectivité.
- **Suivi du seuil des recettes lucratives** (81 051 € en 2026) : alerte à 80 % puis au dépassement. Au-delà de ce seuil, l'association devient assujettie et entre dans la réforme.

> **Où en est l'association ?** Une association **non assujettie** à la TVA (gestion désintéressée, recettes lucratives sous le seuil) **n'a aucune obligation** d'émission, de réception ou d'e-reporting. Elle peut continuer à envoyer des PDF : le Factur-X est un plus, lisible par tous. Une association **assujettie mais exonérée** doit **pouvoir recevoir** des factures électroniques depuis le 1er septembre 2026 via une plateforme agréée. **Les factures aux mairies passent par Chorus Pro** quel que soit le statut. À valider avec l'expert-comptable.

### Flux bancaires
- **Prélèvements SEPA**
  - mandats (RUM automatique, formulaire de mandat à faire signer, IBAN contrôlé puis masqué) ;
  - échéances mensuelles des adhésions, factures mensuelles ;
  - **fichier pain.008.001.08** (format recommandé par le CFONB) à déposer dans la banque en ligne ;
  - séquences FRST puis RCUR, une seule opération par mandat et par remise ;
  - **prénotification par e-mail** ;
  - gestion des **rejets** (avec représentation).
- **Virements groupés** aux intervenants et fournisseurs : **fichier pain.001.001.09**, puis écritures de dépense créées à l'exécution.
- **Relevés** :
  - import **CSV, OFX ou camt.053** ;
  - un virement qui cite « FAC-2026-0001 » solde la facture ;
  - le crédit d'une remise de prélèvements la valide ;
  - les doublons sont ignorés.
- **API bancaire Qonto** : synchronisation quotidienne des opérations (clé API). Pour les banques traditionnelles, il n'existe pas d'API ouverte aux associations : l'import de relevé reste la voie fiable.
  - GoCardless Bank Account Data n'accepte plus de nouveaux comptes.
  - Les agrégateurs (Bridge, Powens, Tink) fonctionnent sur devis, ce qui est trop cher pour une seule association.

### Améliorations issues de l'analyse
- **Relances automatiques** :
  - factures en retard : à J+7 puis à J+21 ;
  - adhésions non finalisées : tous les 14 jours, 3 fois au maximum ;
  - désactivables.
- **Statistiques de saison** : effectifs, nouveaux et réinscrits (fidélité), âges, femmes / hommes, communes, mineurs, remplissage et assiduité par cours, export Excel. Ce sont les chiffres demandés par la mairie, l'ANS et la fédération.
- **Budget prévisionnel** comparé au réalisé, par compte, repris de la saison précédente en un clic. Il sert au dossier de subvention (Cerfa 12156) et au rapport financier.
- **Bénévolat** : heures par personne et par activité, équivalent temps plein, valorisation (comptes 86 et 87) au taux choisi.
- **Export FEC** (fichier des écritures comptables au format normé) pour l'expert-comptable.
- **Tableau de bord** : nouvelles alertes (factures en retard, brouillons mensuels, prélèvements à préparer, seuil des recettes lucratives).

## 4. Ce qui reste à faire (par ordre d'intérêt)

1. **AG en ligne** : convocation, émargement, quorum, **vote électronique** et pouvoirs, PV prérempli. C'est le poste le plus chronophage selon les comparatifs.
2. **Dossier de subvention** : préremplir le Cerfa 12156 (budget de l'action) et le compte rendu financier Cerfa 15059 à partir du budget et des statistiques.
3. **E-mails groupés segmentés** (par cours, statut, saison) avec suivi d'ouverture. Aujourd'hui, la communication passe par les fils de discussion et les notifications.
4. **Carte d'adhérent numérique avec QR code** : pointage par scan, cartes de 10 séances décomptées automatiquement.
5. **Licences fédérales** (FFY, EPGV, UFOLEP…) : import et export.
6. **Plateforme agréée** : envoi direct du XML par API, si l'association devient assujettie ou si une collectivité l'exige. Il faudra choisir la plateforme.
7. **Chorus Pro par API (PISTE)**, quand le volume de factures aux collectivités le justifie. Le dépôt manuel gratuit suffit pour quelques factures par mois.
8. **Prélèvement par un prestataire** (GoCardless : 1 % + 0,20 € plafonné à 2 €, -25 % pour les associations ; Stripe SEPA : 0,35 €) pour déléguer les mandats en ligne et les rejets, si la gestion maison devient lourde.

## 5. Points à valider avec l'expert-comptable ou la banque

- Le régime TVA de l'association : catégorie O ou E dans le XML, et le code d'exonération.
- Le seuil des recettes lucratives et les comptes à y inclure (706 et 707 par défaut).
- Les formats de fichiers SEPA acceptés par la banque : pain.008.001.08 et pain.001.001.09 sont générés ; certaines banques demandent encore les versions .02 et .03.
- Le délai de remise des prélèvements imposé par la banque, et le délai de prénotification (14 jours par défaut, à réduire s'il est écrit dans le mandat ou le règlement intérieur).
- Le taux horaire de valorisation du bénévolat.
