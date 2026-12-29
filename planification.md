# Plan de réalisation de la plateforme CSMS

**Objectif de la V1** — Un citoyen dépose une réclamation et suit son traitement. La plateforme identifie le service compétent, demande une validation humaine si nécessaire, choisit un agent éligible et affiche une estimation actualisée du délai de résolution.

**Hypothèse de planning** — 12 semaines pour une personne à temps plein, à ajuster selon la durée du stage. Le premier parcours opérationnel concerne la facturation de l’eau chez SRM. Il permet de tester toute la chaîne avant de généraliser les règles à la CNSS et à l’ONCF.

| Échéance | Démonstration attendue |
|---|---|
| Fin S3 | Déposer une réclamation depuis le navigateur et la retrouver après redémarrage. |
| Fin S5 | Classer le dossier avec RAC, corriger une décision et terminer un traitement manuel. |
| Fin S8 | Comparer les agents éligibles, affecter le dossier et annoncer une fourchette de résolution. |
| Fin S10 | Recalculer le délai après un imprévu et superviser plusieurs administrations. |
| Fin S12 | Installer la V1, rejouer la démonstration et présenter les résultats des tests. |

## 1. Point de départ et architecture

Le dépôt contient le [moteur RAC](DESCRIPTION_PROJET.md), son [API FastAPI](rac_scms/api.py), l’ontologie, les fiches métier et le corpus annoté. Les applications React et Spring Boot, les données de suivi et les deux moteurs métier restent à créer. Le corpus de classification ne fournit pas à lui seul les durées réelles de traitement nécessaires au futur modèle de prédiction.

```mermaid
flowchart LR
    UI[React et TypeScript] -->|REST| API[Spring Boot]
    API --> DB[(PostgreSQL)]
    API -->|POST /classify| RAC[FastAPI RAC existant]
    API --> R[Validation et suivi]
    R --> F[Filtrage des agents]
    F --> E[Estimation par agent]
    E --> A[Affectation]
    A --> S[Suivi et recalcul]
    S --> DB
```

Développer le frontend et le backend séparément, puis les connecter dès la semaine 3. Garder les modules d’affectation et d’estimation dans Spring Boot. Le navigateur passe uniquement par l’API métier. Conserver le projet Python à son emplacement actuel et créer les applications dans des répertoires distincts.

| Composant proposé | Responsabilité | Port local |
|---|---|---|
| React, TypeScript, Vite | Interfaces des cinq rôles | 5173 |
| Spring Boot, Spring Security, JPA | Accès, cycle de vie, appels RAC, règles et notifications | 8080 |
| PostgreSQL, Flyway | Données métier, historique et migrations | 5432 |
| FastAPI existante | Classification et consultation de l’ontologie | 8000 |

## 2. Réalisation semaine par semaine

Chaque semaine se termine par une démonstration sur des données fictives, des tests reproductibles et une mise à jour de la documentation. Cocher les tâches après vérification du résultat attendu.

### S1 — Cadrer le parcours et vérifier RAC

- [ ] Valider avec l’encadrant les cinq rôles, les statuts, les horaires ouvrés et les règles de priorité. Dessiner les diagrammes de cas d’utilisation et de séquence.
- [ ] Préparer un jeu de démonstration avec deux citoyens, un validateur CSMS, plusieurs agents de spécialités différentes, un responsable et un administrateur.
- [ ] Démarrer l’API avec le corpus complet. Par défaut, elle utilise `data_reclamation.csv`. Pour la première intégration, choisir TF-IDF et désactiver le LLM.
- [ ] Vérifier par HTTP les trois routes ci-dessous, enregistrer les réponses utiles et ajouter des tests de contrat. Couvrir une décision acceptée, une décision à revoir et une indisponibilité simulée.

Les 17 tests Python existants ont réussi. Les trois routes ont renvoyé HTTP 200 lors d’un essai en mémoire avec TF-IDF. Le premier jalon inclut la vérification du serveur sur le port 8000, puis de la connexion depuis Spring Boot.

Exécuter ces commandes dans un premier terminal à la racine du dépôt avec l’environnement Python existant.

```bash
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 .venv/bin/python -m pytest -q tests_test_*.py
RAC_HISTORICAL=corpus_metadata.json RAC_SEMANTIC_BACKEND=tfidf RAC_USE_LLM=0 \
  .venv/bin/python -m rac_scms.api --host 127.0.0.1 --port 8000
```

Vérifier les trois routes depuis un second terminal.

```bash
curl -fsS http://127.0.0.1:8000/health
curl -fsS http://127.0.0.1:8000/ontology
curl -fsS http://127.0.0.1:8000/classify \
  -H 'Content-Type: application/json' \
  -d '{"text":"Ma facture d’eau est trop élevée"}'
```

**Validation** — Le service indique 4 000 réclamations et 33 fiches. L’équipe sait lire `decision.status`, le triplet proposé et `valid_ontology`. Les tests HTTP doivent être reproductibles avant l’intégration Spring.

### S2 — Construire la base de données et les accès

- [ ] Initialiser Spring Boot, PostgreSQL et les migrations Flyway. Préparer le diagramme de classes et le schéma relationnel.
- [ ] Créer les tables utilisateurs, rôles, administrations, services, types, agents et spécialités. Importer les codes de `GET /ontology` et contrôler les correspondances.
- [ ] Implémenter la connexion et les autorisations côté serveur. Créer le squelette React, la page de connexion et la navigation par rôle.

| Rôle | Périmètre de la V1 |
|---|---|
| Citoyen | Déposer, consulter ses dossiers et fournir des compléments. |
| Agent CSMS | Vérifier, corriger et justifier une orientation. |
| Agent administratif | Traiter ses dossiers affectés et répondre au citoyen. |
| Responsable | Gérer capacités, spécialités, absences et réaffectations dans son périmètre. |
| Administrateur | Gérer les comptes, les rôles et les paramètres globaux. |

**Validation** — Une base vide peut être reconstruite par migrations. Un agent CNSS ne peut pas accéder à la file SRM, même par appel direct à l’API métier.

### S3 — Livrer le premier parcours citoyen

- [ ] Créer les réclamations et l’historique horodaté des statuts. Générer une référence unique et enregistrer le dépôt avant tout appel à RAC.
- [ ] Développer `POST /api/reclamations`, `GET /api/reclamations` et `GET /api/reclamations/{id}` dans Spring Boot.
- [ ] Connecter le formulaire React, la liste et la fiche de suivi. Gérer les erreurs de saisie et les doubles soumissions.

**Validation** — Un citoyen retrouve son dossier après redémarrage. Un second citoyen ne peut ni le lire ni le modifier.

### S4 — Relier Spring Boot à RAC et gérer la validation humaine

- [ ] Créer `RacAIClient`. Envoyer le texte à `POST /classify`. Stocker séparément la décision initiale et l’orientation finale, avec auteur et motif des corrections.
- [ ] Autoriser l’orientation automatique uniquement pour `accepted`, `valid_ontology = true` et un triplet connu du backend. Envoyer les cas ambigus à l’agent CSMS.
- [ ] Construire l’écran de correction avec listes dépendantes administration → service → type. Ne pas exposer les textes des dossiers similaires au citoyen.
- [ ] Prévoir un délai maximal d’appel, des reprises limitées et une file des dossiers en attente. Empêcher qu’une réponse tardive écrase une correction humaine.
- [ ] Tester le cas où une fiche partielle précède le meilleur candidat complet dans [classifier.py](rac_scms/classifier.py). Empêcher le candidat retenu de confirmer lui-même son type.

**Validation** — Un arrêt de RAC ne perd aucun dépôt. Une classification invalide reste bloquée avant affectation. Une reprise ne crée pas de doublon.

### S5 — Terminer le traitement manuel de bout en bout

- [ ] Créer la file du responsable et l’affectation manuelle à un agent du bon service. Conserver l’historique des affectations.
- [ ] Livrer l’espace agent avec prise en charge, demande de complément, réponse et résolution. Distinguer les notes internes des messages visibles par le citoyen.
- [ ] Ajouter le suivi des changements d’état et les notifications dans l’application.

**Parcours nominal** — Déposée → À classifier → À affecter → Affectée → En traitement → Résolue → Clôturée.

**Cas particuliers** — Une décision ambiguë passe par « À valider ». Une demande de pièce passe par « En attente du citoyen », puis revient en traitement après réponse.

**Validation** — Un dossier peut être résolu et clôturé avant même l’ajout des règles automatiques. Chaque transition indique sa date et son auteur.

### S6 — Calculer la disponibilité et la charge réelle

- [ ] Ajouter les horaires, absences, capacités en heures, spécialités par type, niveaux de maîtrise et langues. Prévoir une interface de gestion pour le responsable.
- [ ] Définir les durées de référence par type, les critères de complexité et les priorités. Versionner les paramètres et leur date d’effet.
- [ ] Calculer le travail restant, la file par priorité puis ancienneté et les taux de charge du service et de l’administration sur une même période.
- [ ] Exclure les heures déjà réalisées et le temps d’attente passive. Signaler une capacité nulle sans effectuer de division.

**Validation** — Quatre dossiers ayant respectivement 2, 3, 3 et 4 heures restantes représentent 12 heures de charge. Si le dernier est moins prioritaire, le nouveau dossier attend 8 heures de travail.

### S7 — Estimer le délai avec des règles statiques

- [ ] Définir l’interface `ResolutionTimeEstimator` et son implémentation `RuleBasedEstimator`. Calculer une date pour chaque agent éligible avant de choisir l’agent.
- [ ] Construire le calendrier ouvré avec horaires, congés et jours fériés configurables dans le fuseau `Africa/Casablanca`.
- [ ] Enregistrer chaque estimation avec ses facteurs, la version des règles et l’instant du calcul. Prévoir une fourchette et une explication simple.

**Règles initiales à valider avec les responsables**

| Élément | Mode de calcul |
|---|---|
| Attente de l’agent | Somme des heures restantes des tâches qui passent avant le dossier, travail en cours inclus s’il ne peut pas être interrompu. |
| Traitement actif | Durée de base × coefficient de complexité × coefficient d’expertise. |
| Validation partagée | Durée de validation × coefficient de charge de la ressource compétente. |
| Dépendances | Additionner les étapes successives et retenir la plus longue des tâches simultanées qui commencent ensemble. |
| Date de résolution | Placer les étapes sur les calendriers de leurs intervenants à partir de l’heure de calcul. |

Appliquer la charge du service à une validation locale et celle de l’administration à une étape centrale distincte. Éviter de compter deux fois la même file. Sans agent éligible, afficher « En attente d’affectation ». Si une pièce indispensable manque, indiquer que la date dépend de sa réception.

**Test de référence** — Avec 8 h en file, 4 h de base, une complexité de 1,70, une expertise de 0,90 et 4 h de validation majorées par un facteur de 1,30, le résultat doit être `8 + 4 × 1,70 × 0,90 + 4 × 1,30 = 19,32 h`. À 6 h ouvrées par jour, une marge provisoire de −15 % à +30 % et un arrondi supérieur donnent **3 à 5 jours ouvrés**. Cette fourchette reste à calibrer sur des cas réels.

### S8 — Automatiser l’affectation

- [ ] Filtrer les agents par administration, service, spécialité, disponibilité et capacité après ajout du dossier. Appliquer les mêmes contraintes à la réaffectation manuelle.
- [ ] Comparer les agents admissibles avec les estimations de S7. Normaliser chaque note entre 0 et 1, une durée plus courte donnant une meilleure note.
- [ ] Tester une pondération initiale de 40 % pour le délai, 30 % pour la maîtrise de la spécialité, 15 % pour la qualité historique, 10 % pour la langue et 5 % pour l’équité. Donner une note neutre aux nouveaux agents sans historique. Départager les égalités par l’affectation la plus ancienne.
- [ ] Vérifier à nouveau la capacité dans une transaction, réserver la charge et garantir une seule affectation active par dossier. Enregistrer les motifs du choix.
- [ ] Si personne n’est éligible, alerter le responsable et réessayer à la libération de capacité.

**Validation** — Deux dossiers simultanés ne dépassent pas la capacité d’un agent. Le citoyen voit la fourchette de résolution, le responsable peut expliquer le choix et le modifier avec justification.

### S9 — Recalculer les délais et conserver les données utiles

- [ ] Déclencher un recalcul après absence, urgence, réaffectation, changement de complexité, réception d’une pièce ou résolution d’un dossier précédent. Actualiser aussi les autres dossiers de la file concernée.
- [ ] Conserver les estimations successives, les périodes de suspension et la date réelle de résolution. Ne jamais remplacer la première prévision par la dernière.
- [ ] Montrer la dernière fourchette, la date de mise à jour et le motif du changement. Notifier le citoyen si la fourchette change.

**Validation** — Simuler une absence suivie d’une réaffectation. L’historique permet de retrouver les prévisions avant et après l’événement, ainsi que la durée finalement observée.

### S10 — Étendre aux administrations et livrer les tableaux de bord

- [ ] Configurer des spécialités, agents et calendriers de démonstration pour CNSS et ONCF. Vérifier la couverture des types de l’ontologie et signaler ceux qui ne disposent pas de règles.
- [ ] Afficher au responsable les charges, files, dossiers sans agent et retards de son périmètre. Permettre à l’administrateur de gérer comptes et paramètres.
- [ ] Mesurer les corrections de classification, les délais réels, les erreurs de prévision et la répartition du travail. Distinguer les simulations des observations réelles.

**Validation** — Rejouer un cas par administration. Aucun dossier ne peut être affecté à une entreprise différente de celle de son orientation validée.

### S11 — Tester la plateforme et corriger les anomalies

- [ ] Automatiser les tests unitaires des règles, les tests d’intégration Spring Boot/PostgreSQL/RAC et les parcours navigateur par rôle.
- [ ] Vérifier les scénarios de panne, concurrence, dossier incomplet, week-end, capacité nulle, absence, priorité et correction humaine. Vérifier que les dossiers anciens ne restent pas bloqués indéfiniment.
- [ ] Évaluer RAC avec un jeu de test séparé de l’index. Comparer TF-IDF et MiniLM sur les mêmes exemples. Mesurer l’exactitude du triplet et le taux de révision humaine.
- [ ] Vérifier que les journaux et les réponses publiques n’exposent ni secrets ni réclamations de tiers. Utiliser des exemples fictifs pour la soutenance.

**Validation** — Archiver les résultats, corriger les défauts bloquants et documenter les limites restantes. Réserver la fin de semaine aux corrections.

### S12 — Déployer et préparer la soutenance

- [ ] Préparer Docker Compose pour React, Spring Boot, FastAPI et PostgreSQL. Documenter la configuration, les migrations, le chargement des exemples et les contrôles de démarrage.
- [ ] Tester un démarrage depuis une base vide, une sauvegarde et une restauration. Vérifier que les historiques restent disponibles.
- [ ] Finaliser le rapport, les diagrammes, les contrats API et les guides par rôle. Préparer une démonstration avec un cas automatique, un cas corrigé et un cas sans agent disponible.

**Validation** — Une autre personne peut installer la plateforme en suivant le guide et reproduire les trois scénarios.

## 3. Après la V1 — Passer des règles au Machine Learning

Le passage au modèle dépend du volume et de la diversité des dossiers réellement résolus. Conserver les règles comme référence et solution de repli.

1. **Collecter dès la S7.** Conserver à chaque prévision le type, la priorité, la complexité, les charges, le calendrier, les dépendances connues et la version des règles. Utiliser des identifiants pseudonymisés pour l’analyse.
2. **Définir la cible.** Mesurer le délai restant entre la prévision et la résolution en heures calendaires. Comparer les dates prédites et réelles dans la même unité. Distinguer la prévision initiale des révisions ultérieures.
3. **Calibrer les règles.** Comparer les durées de référence aux médianes observées par type. Examiner séparément les dossiers encore ouverts pour éviter de sous-estimer les délais longs.
4. **Entraîner et comparer.** Tester une régression simple puis CatBoost ou XGBoost. Séparer les données chronologiquement, garder toutes les prévisions d’un même dossier dans le même ensemble et exclure les informations inconnues lors de la prévision.
5. **Décider du déploiement.** Comparer sur les mêmes dossiers l’erreur absolue moyenne, la sous-estimation et la couverture des fourchettes par service. Tester le modèle en parallèle des règles avant de l’utiliser pour les citoyens ou l’affectation.

## 4. Priorités si la durée du stage change

**À préserver** — Le dépôt, les droits d’accès, la validation humaine, le traitement manuel de secours, l’affectation par spécialité et charge, l’estimation par règles, l’historique et les tests de bout en bout.

**À décaler en premier** — Les exports PDF ou Excel, les notifications externes, les tableaux de bord avancés, la gestion complète des pièces jointes et l’entraînement du modèle prédictif. Si le calendrier se resserre, démontrer d’abord le parcours complet sur SRM et conserver les contrôles d’isolation entre administrations.
