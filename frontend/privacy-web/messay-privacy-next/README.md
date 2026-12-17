# MESSAY SARLU — Portail juridique Next.js

Version locale de prévisualisation avec routes en slugs. Next.js 16 + React + Tailwind CSS 4.

## Provenance et validation

Les informations de société sont recopiées du RCCM fourni : MESSAY SARLU, RCCM CI-DAB-01-2026-B13-00204, capital 5 000 000 FCFA, siège à Songon Dagbé / Carrefour Jacqueville, gérant SYLLA DAOUDA.
Les fonctionnalités de transport correspondent au projet décrit par son développeur : trajets interurbains multi-compagnies, attribution des sièges par la compagnie après paiement confirmé, tricycle avec suivi GPS conducteur pendant la course. Les termes de l'ancien `TermsScreen.tsx` NE SONT PAS un contrat commercial validé. L'utilisation de GeniusPay est une intégration technique et ne confirme pas sa mise en production.

Toute mention `[À CONFIRMER]` ou entre crochets doit être validée : e-mail légal et données personnelles, délais de conservation, procédure réelle de suppression, conditions de paiement/remboursement, prestataires et transfert internationaux, durée et procédure de litiges, consentement des traceurs.

**Ne pas soumettre à Google Play ni publier comme documents contractuels en l'état.** La page de suppression de compte doit être adossée à un traitement réellement opérationnel avant que Google Play puisse la considérer suffisante.

## Démarrer

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000/legal.

## Slugs

- `/legal` : centre juridique
- `/legal/confidentialite` : politique de confidentialité
- `/legal/politique-confidentialite` : redirection vers la politique
- `/legal/cgu` : conditions générales
- `/legal/mentions-legales` : mentions légales
- `/legal/cookies` : cookies
- `/legal/litiges` : litiges
- `/legal/commercialisation` : commercialisation
- `/legal/remboursements` : remboursements
- `/legal/paiements` : paiements et reversements
- `/legal/suppression-compte` : suppression de compte

`/` reste une page d'accueil pour la politique de confidentialité.

## Appliquer sur le Mac sans écraser le travail

Utiliser le script `installer-dans-messay.py` contenu à la racine de cette archive. Il effectue une sauvegarde avant toute modification, ne touche pas au backend ni au mobile et ne fait aucun commit.
