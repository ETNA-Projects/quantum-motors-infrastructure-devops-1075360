## Plan: Backlog executable Etape 2

Objectif: transformer les exigences de l’etape 2 en tickets courts (1 a 2 heures), ordonnes, avec dependances, priorites, responsable type, et definition de fini.

**Steps**
1. Phase A - Fondations CI/CD (P0)
2. Phase B - Qualite et tests fonctionnels (P0)
3. Phase C - Blue/Green et routage Traefik (P0)
4. Phase D - Logs centralises et preuves de soutenance (P0)
5. Phase E - Bonus securite et observabilite (P1)

**Backlog (tickets 1-2h)**
1. T1 (1h, P0, DevOps): Creer checklist de conformite et definition de fini de l’etape 2. *bloque tous les autres tickets*.
Definition de fini: checklist validee avec 1 critere binaire par exigence.

2. T2 (1h, P0, DevOps): Rendre le role runner parametrable en liste de runners (nom, tags, token/registration). *depends on T1*.
Definition de fini: variables de role supportent au moins 2 runners distincts.

3. T3 (1h, P0, DevOps): Adapter les taches du role runner pour demarrer/enregistrer 2 runners sans conflit de conteneur/config. *depends on T2*.
Definition de fini: 2 conteneurs runner distincts crees sur la cible.

4. T4 (1h, P0, DevOps): Mettre a jour le playbook runner et l’inventaire pour deployer les runners selon la topologie retenue. *parallel with T3 si meme cible; sinon depends on T3*.
Definition de fini: playbook executé sans erreur, 2 runners visibles online dans GitLab.

5. T5 (1h, P0, Backend): Reordonner pipeline backend pour gate stricte tests unitaires avant deploy. *depends on T1*.
Definition de fini: deploy backend impossible si tests unitaires KO.

6. T6 (1h, P0, Frontend): Reordonner pipeline frontend avec gate equivalente. *depends on T1*.
Definition de fini: deploy frontend impossible si tests KO.

7. T7 (1h, P0, Backend): Brancher execution reelle des tests unitaires backend dans CI (pas seulement lint). *depends on T5*.
Definition de fini: job CI lance le script test backend et publie un statut pass/fail exploitable.

8. T8 (1h, P0, Frontend): Ajouter une couche de tests executable en CI (unitaires ou smoke) pour frontend. *depends on T6*.
Definition de fini: job test frontend existe et bloque le deploy si echec.

9. T9 (1h, P0, QA/Backend): Ajouter job tests fonctionnels API en preprod (collection Postman + runner CLI). *depends on T7*.
Definition de fini: job fonctionnel preprod passe/echoue sur des assertions metier claires.

10. T10 (1h, P0, QA/Frontend): Ajouter job smoke front preprod (disponibilite + endpoint critique). *depends on T8*.
Definition de fini: job smoke preprod front bloque le passage en prod en cas d’echec.

11. T11 (1h, P0, DevOps): Definir modeles blue et green pour backend prod (deux deployments + services/selection). *depends on T9*.
Definition de fini: backend blue et green existent simultanement sans coupure.

12. T12 (1h, P0, DevOps): Definir modeles blue et green pour frontend prod. *depends on T10*.
Definition de fini: frontend blue et green existent simultanement sans coupure.

13. T13 (1h, P0, DevOps): Ajouter job deploy prod green backend + verification rollout. *depends on T11*.
Definition de fini: image green backend deployable sans basculer le trafic.

14. T14 (1h, P0, DevOps): Ajouter job deploy prod green frontend + verification rollout. *depends on T12*.
Definition de fini: image green frontend deployable sans basculer le trafic.

15. T15 (1h, P0, QA): Ajouter tests fonctionnels sur prod green avant switch trafic. *depends on T13 and T14*.
Definition de fini: pipeline arrete le switch si tests green echouent.

16. T16 (1h, P0, DevOps): Ajouter job de bascule blue vers green conditionne au succes des tests green. *depends on T15*.
Definition de fini: switch automatique execute uniquement si qualite green OK.

17. T17 (1h, P0, DevOps): Deployer Traefik (chart/manifests) et connecter namespaces applicatifs. *depends on T1*.
Definition de fini: controller Traefik operationnel dans le cluster.

18. T18 (1h, P0, DevOps): Creer routes domaine front.quantum.local et preprod, aligner avec blue/green. *depends on T17 and T16*.
Definition de fini: acces HTTP par domaine, routage vers cible active.

19. T19 (1h, P0, DevOps): Mettre en place collecte logs centralisee minimum viable (agent + agregation + retention basique). *depends on T1*.
Definition de fini: logs front/back/k8s consultables dans un point central.

20. T20 (1h, P0, DevOps): Ajouter emission logs structuree applicative minimale (niveau, service, correlation id si possible). *parallel with T19*.
Definition de fini: logs applicatifs exploitables pour debugging pipeline/deploiement.

21. T21 (1h, P0, DevOps): Valider persistance BDD par scenario rebuild/restart et preuve ecrite. *depends on T1*.
Definition de fini: donnees intactes apres redemarrage MariaDB et redeploiement.

22. T22 (1h, P0, Tech Lead): Aligner documentation finale avec l’etat reel + captures preuve (runners, pipelines, switch, logs). *depends on T4, T16, T18, T19, T21*.
Definition de fini: README coherent et soutenance reproductible.

23. T23 (1h, P1, SecOps): Ajouter scan vuln source/dependances/images dans pipeline. *depends on T7 and T8*.
Definition de fini: job scan execute et seuil de severite defini.

24. T24 (1h, P1, DevOps): Ajouter export logs Ansible vers stack de logs (callback module). *depends on T19*.
Definition de fini: sortie playbooks visible dans outil de logs.

25. T25 (1h, P1, DevOps): Dashboard de deploiements Ansible (statut playbooks/taches/roles). *depends on T24*.
Definition de fini: dashboard consultable avec au moins 3 widgets utiles.

**Relevant files**
- README.md — etat reel, checklist, preuves et guide de demo.
- ansible/roles/install_gitlab_runner/defaults/main.yml — variables multi-runners.
- ansible/roles/install_gitlab_runner/tasks/main.yml — creation/enregistrement runners.
- ansible/roles/install_gitlab_runner/templates/config.toml.j2 — parametrage docker executor.
- ansible/runner.yml — orchestration de deploiement runners.
- ansible/inventory/hosts.ini — cibles runners.
- clo5-backend-master/.gitlab-ci.yml — gates unitaires/fonctionnels/deploy/switch.
- clo5-front-main/.gitlab-ci.yml — gates unitaires/fonctionnels/deploy/switch.
- clo5-backend-master/package.json — scripts tests backend.
- clo5-front-main/package.json — scripts tests frontend.
- k8s/prod/backend.yml — declinaison blue/green backend.
- k8s/prod/frontend.yml — declinaison blue/green frontend.
- k8s/preprod/backend.yml — cible tests fonctionnels preprod.
- k8s/preprod/frontend.yml — cible smoke tests preprod.
- k8s/prod/mariadb.yml — preuve persistance prod.
- k8s/preprod/mariadb.yml — preuve persistance preprod.
- k8s/namespaces.yml — segmentation environnementale.
- ansible/ansible.cfg — base callbacks/logging Ansible.

**Verification**
1. Verifier qu’au moins 2 runners sont online et prennent des jobs en parallele.
2. Verifier que les jobs deploy sont bloques si tests unitaires ou fonctionnels echouent.
3. Verifier que green est deployee, testee, puis seulement ensuite basculee.
4. Verifier l’accessibilite de front.quantum.local via Traefik.
5. Verifier la collecte centralisee des logs app + cluster.
6. Verifier persistance MariaDB apres restart/rebuild.
7. Verifier coherence README versus etat reel deploye.

**Decisions**
- Prioriser la conformite stricte des exigences obligatoires avant les bonus.
- Utiliser l’IA pour accelerer production de YAML/CI/tests, puis validation humaine sur cluster.
- Garder des tickets courts et testables pour limiter les regressions.

**Further Considerations**
1. Avec IA: estimer 3.5 a 5 jours.homme pour T1-T22; sans IA: 5 a 7 jours.homme.
2. Temps incompressibles: build images, rollout cluster, debugging reseau et permissions.
3. Si delai tendu: livrer T1-T22 d’abord, puis T23-T25 en extension bonus.
