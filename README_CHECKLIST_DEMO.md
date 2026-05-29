# README CHECKLIST DEMO - ETAPE 0BIS + BONUS

Ce document est une checklist de demonstration.
Objectif: montrer pas a pas que chaque exigence est fonctionnelle.

## 0) Preparation avant demo

- [ ] Ouvrir un terminal WSL.
- [ ] Se placer dans le dossier Ansible:
  - cd /mnt/c/etna/Quantum\ Motors/group-1071489/ansible
- [ ] Forcer la config Ansible (important sous /mnt/c):
  - export ANSIBLE_CONFIG=/mnt/c/etna/Quantum\ Motors/group-1071489/ansible/ansible.cfg
- [ ] Verifier l acces cluster depuis VM1:
  - ansible -i inventory/hosts.ini vm1 -b -m shell -a "export KUBECONFIG=/etc/kubernetes/admin.conf; kubectl get nodes" -o
- [ ] Verifier que les 2 runners GitLab sont online (sans cela tout pipeline reste en pending):
  - ansible -i inventory/hosts.ini vm1 -b -m shell -a "docker ps --format '{{.Names}} {{.Status}}'" -o
  - Ouvrir http://172.16.248.240/admin/runners et verifier statut "online" pour gitlab-runner-1 et gitlab-runner-2.
- [ ] (Local machine) Ajouter les domaines dans hosts:
  - 172.16.248.235 front.quantum.local api.quantum.local preprod.front.quantum.local preprod.api.quantum.local

Preuve attendue:

- 3 noeuds Kubernetes en Ready.
- 2 runners GitLab "online".

---

## 1) Systeme CI/CD et runners (consigne Ansible runner role + min 2 runners)

Fichiers de preuve:

- ansible/runner.yml
- ansible/roles/install_gitlab_runner/defaults/main.yml
- ansible/roles/install_gitlab_runner/tasks/main.yml

Checklist:

- [ ] Lancer le playbook runners:
  - ansible-playbook -i inventory/hosts.ini runner.yml
- [ ] Verifier les conteneurs runners sur VM1:
  - ansible -i inventory/hosts.ini vm1 -b -m shell -a "docker ps --format '{{.Names}}'" -o
- [ ] Verifier que les 2 runners existent:
  - gitlab-runner-1
  - gitlab-runner-2
- [ ] Verifier dans GitLab UI que les 2 runners sont actifs.

Preuve attendue:

- 2 runners en etat online/active.

Capture conseillee:

- sortie docker ps
- ecran GitLab Runners

---

## 2) Pipelines CI/CD backend et frontend

Fichiers de preuve:

- clo5-backend-master/.gitlab-ci.yml
- clo5-front-main/.gitlab-ci.yml

### 2.1 Verification structure pipeline

- [ ] Verifier stages backend:
  - test, build, security, deploy_preprod, validate_preprod, detect_slot, deploy_green, validate_green, switch_traffic, rollback, maintenance
- [ ] Verifier stages frontend:
  - test, build, security, deploy_preprod, validate_preprod, detect_slot, deploy_green, validate_green, switch_traffic, rollback
- [ ] Backend: jobs unit-tests (jest + mariadb), lint (eslint).
- [ ] Frontend: jobs unit-tests (tsc --noEmit + next build) et lint (next lint).

### 2.2 Demonstration preprod (push sur branche preprod)

- [ ] Push sur branche preprod (backend puis frontend).
- [ ] Verifier pipeline ordre:
  1. tests unitaires + lint
  2. build + push image
  3. security scan (scan-source + scan-image)
  4. deploy_preprod
  5. functional-preprod (curl /health backend, curl html frontend)
  6. Pipeline s arrete apres validate_preprod (deploy_green only main).

Commandes de verification cluster:

- ansible -i inventory/hosts.ini vm1 -b -m shell -a "export KUBECONFIG=/etc/kubernetes/admin.conf; kubectl -n preprod get deploy,svc,pod" -o

Preuve attendue:

- jobs preprod en success
- pods preprod Running
- jobs deploy_green / validate_green / switch_traffic absents (only:main).

### 2.3 Demonstration prod blue/green (push sur branche main)

Sur main, le pipeline traverse l integralite du flow exige par la consigne:

- [ ] Push sur branche main (backend puis frontend).
- [ ] Verifier pipeline ordre complet:
  1. tests unitaires + lint
  2. build + push image
  3. security scan (scan-source + scan-image)
  4. deploy_preprod (le meme env preprod sert de staging)
  5. functional-preprod (validation fonctionnelle preprod)
  6. detect_slot (lit le selector actif du Service prod, calcule le slot cible)
  7. deploy_green (deploie la nouvelle version sur le slot inactif)
  8. functional-green-prod (valide la nouvelle version sur ClusterIP du slot)
  9. switch_traffic (patch selector du Service prod)
  10. rollback disponible en manual

Commandes de verification selector service apres switch:

- ansible -i inventory/hosts.ini vm1 -b -m shell -a "export KUBECONFIG=/etc/kubernetes/admin.conf; echo -n backend_selector=; kubectl -n prod get svc backend -o jsonpath='{.spec.selector.app}'; echo; echo -n frontend_selector=; kubectl -n prod get svc frontend -o jsonpath='{.spec.selector.app}'; echo" -o

Comportement attendu (alternance vraie):

- 1er run main: ACTIVE = backend (legacy) -> TARGET = backend-green. Apres switch selector pointe vers backend-green.
- 2eme run main: ACTIVE = backend-green -> TARGET = backend-blue. Apres switch selector pointe vers backend-blue.
- 3eme run main: ACTIVE = backend-blue -> TARGET = backend-green. Etc.
- Le slot precedent reste vivant pour permettre un rollback rapide.

Preuve attendue:

- pipeline complet en success sur main.
- selector backend et frontend qui alternent entre slot blue et slot green.

Capture conseillee:

- graphe pipeline GitLab (ordre lineaire test -> ... -> switch_traffic).
- sortie selectors apres 2 deploiements main consecutifs (alternance visible).

### 2.4 Demonstration rollback (bonus operationnel)

- [ ] Apres un switch reussi, declencher manuellement le job rollback-prod dans la pipeline.
- [ ] Verifier le selector revient a la valeur ACTIVE_SLOT precedente.

Preuve attendue:

- selector du Service backend / frontend revenu sur le slot precedent.

### 2.5 Note sur les scans de securite

- Les jobs scan-source et scan-image sont **non-bloquants** (--exit-code 0).
- Ils sont la pour observabilite / remediation, pas pour casser un deploiement.
- Severites trackees: HIGH, CRITICAL.

### 2.6 Note sur Docker Hub rate limit

- Les images publiques (node:20-alpine, mariadb:11, alpine/k8s, curlimages/curl, aquasec/trivy) sont pull depuis Docker Hub par les runners.
- Pour eviter le rate limit (consigne explicite), configurer la variable CI/CD GitLab DOCKER_AUTH_CONFIG au niveau Group / Project Settings -> CI/CD -> Variables (type "File" ou "Variable" masque):
  ```json
  {
    "auths": {
      "https://index.docker.io/v1/": {
        "auth": "<base64(username:dockerhub_personal_access_token)>"
      }
    }
  }
  ```
- Les runners liront cette variable au pull des images.

---

## 3) Reverse proxy + load balancing + domaine front.quantum.local

Fichiers de preuve:

- k8s/traefik/traefik.yml
- k8s/prod/ingress.yml
- k8s/preprod/ingress.yml
- ansible/infrastructure.yml

Checklist:

- [ ] Reappliquer infra (si besoin):
  - ansible-playbook -i inventory/hosts.ini infrastructure.yml
- [ ] Verifier Traefik:
  - ansible -i inventory/hosts.ini vm1 -b -m shell -a "export KUBECONFIG=/etc/kubernetes/admin.conf; kubectl -n traefik get deploy,svc,pod" -o
- [ ] Verifier Ingress:
  - ansible -i inventory/hosts.ini vm1 -b -m shell -a "export KUBECONFIG=/etc/kubernetes/admin.conf; kubectl get ingress -A" -o
- [ ] Tester front domain:
  - curl -m 20 -s -o /dev/null -w 'front=%{http_code}\n' -H 'Host: front.quantum.local' http://172.16.248.235:32080/
- [ ] Tester api domain:
  - curl -m 20 -s -o /dev/null -w 'api=%{http_code}\n' -H 'Host: api.quantum.local' http://172.16.248.235:32080/health

Preuve attendue:

- Traefik deployment 1/1
- ingress prod et preprod presents
- front=200 et api=200

---

## 4) Collecte des logs services deployes

Fichiers de preuve:

- k8s/observability/logging.yml

Checklist:

- [ ] Verifier stack logs:
  - ansible -i inventory/hosts.ini vm1 -b -m shell -a "export KUBECONFIG=/etc/kubernetes/admin.conf; kubectl -n observability get deploy,ds,pod" -o
- [ ] Verifier fluent-bit DaemonSet 3/3.
- [ ] Verifier loki Running.

Option demonstration requete Loki:

- [ ] Port-forward:
  - kubectl -n observability port-forward svc/loki 3100:3100
- [ ] Dans un autre terminal:
  - curl -s http://127.0.0.1:3100/loki/api/v1/labels

Preuve attendue:

- fluent-bit Ready sur tous les noeuds
- loki accessible

---

## 5) Persistance BDD (obligatoire)

Fichiers de preuve:

- k8s/prod/mariadb.yml
- k8s/preprod/mariadb.yml
- ansible/verify_persistence.yml
- ansible/repair_prod_mariadb.yml (reparation si tc.log corrompu)

Checklist:

- [ ] Verifier PV/PVC:
  - ansible -i inventory/hosts.ini vm1 -b -m shell -a "export KUBECONFIG=/etc/kubernetes/admin.conf; kubectl get pv,pvc -A" -o
- [ ] Lancer test persistance prod:
  - ansible-playbook -i inventory/hosts.ini verify_persistence.yml
- [ ] Verifier message final:
  - Persistence check PASSED: marker is still present after restart

Si echec tc.log:

- [ ] Lancer reparation:
  - ansible-playbook -i inventory/hosts.ini repair_prod_mariadb.yml
- [ ] Relancer verify_persistence.yml

Preuve attendue:

- test de persistance PASS
- marker retrouve apres restart deployment mariadb

---

## 6) BONUS - checks de vulnerabilites pipeline

Fichiers de preuve:

- clo5-backend-master/.gitlab-ci.yml
- clo5-front-main/.gitlab-ci.yml

Checklist:

- [ ] Verifier job scan-source present dans backend et frontend.
- [ ] Verifier job scan-image present dans backend et frontend.
- [ ] Relancer un pipeline preprod et un pipeline main.
- [ ] Verifier execution des jobs security dans GitLab UI.

Preuve attendue:

- jobs scan-source et scan-image executes dans les 2 projets (non-bloquants, severites HIGH/CRITICAL listees).

---

## 7) BONUS - Elasticsearch + Kibana

Fichiers de preuve:

- k8s/observability/elk.yml
- ansible/infrastructure.yml

Checklist:

- [ ] Verifier deploiements ELK:
  - ansible -i inventory/hosts.ini vm1 -b -m shell -a "export KUBECONFIG=/etc/kubernetes/admin.conf; kubectl -n observability get deploy,svc,pod" -o
- [ ] Verifier acces Elasticsearch:
  - curl -s http://172.16.248.235:30920/_cluster/health
- [ ] Verifier acces Kibana:
  - ouvrir http://172.16.248.235:30601

Preuve attendue:

- elasticsearch Running
- kibana Running

---

## 8) BONUS - logs Ansible vers ELK (callback module)

Fichiers de preuve:

- ansible/ansible.cfg
- ansible/callback_plugins/elk_callback.py

Checklist:

- [ ] Verifier config callback active dans ansible.cfg:
  - callback_plugins = ./callback_plugins
  - callbacks_enabled = elk_callback
- [ ] Declencher un event Ansible:
  - ansible -i inventory/hosts.ini vm1 -m ping -o
- [ ] Verifier index ansible-logs:
  - curl -s http://172.16.248.235:30920/_cat/indices/ansible-logs?v

Preuve attendue:

- docs.count augmente apres execution d un playbook/commande Ansible.

---

## 9) BONUS - Dashboard Kibana (playbooks, taches, roles/machines)

Objectif:

- visualiser statut playbooks et taches
- visualiser quels roles sont deployes sur quelles machines

Checklist de configuration Kibana:

- [ ] Creer Data View: ansible-logs\*
- [ ] Creer visualisation 1 (Statut playbooks):
  - Filtre KQL: event_type : "playbook_on_stats"
  - Metrique: Sum(failures_total)
  - Breakdown: playbook.keyword
- [ ] Creer visualisation 2 (Statut taches):
  - Filtre KQL: event_type : "runner_on_ok" OR event_type : "runner_on_failed" OR event_type : "runner_on_unreachable"
  - Colonnes: task.keyword, host.keyword, role.keyword, event_type
- [ ] Creer visualisation 3 (Roles par machine):
  - Filtre KQL: event_type : "runner_on_ok" AND role : \*
  - Colonnes: role.keyword, host.keyword, playbook.keyword
- [ ] Sauvegarder dashboard: Ansible Deployments Overview

Preuve attendue:

- dashboard avec 3 widgets et donnees recues en temps reel.

---

## 10) SUPER BONUS - relance auto du playbook en echec

Fichier de preuve:

- ansible/scripts/retry_failed_playbook_from_elk.py

Checklist:

- [ ] Dry-run:
  - python3 scripts/retry_failed_playbook_from_elk.py --playbook-dir . --inventory inventory/hosts.ini --ansible-config /mnt/c/etna/Quantum\ Motors/group-1071489/ansible/ansible.cfg --dry-run
- [ ] Verifier message:
  - Dry-run: would retry <playbook>
- [ ] Relance effective (sans --dry-run):
  - python3 scripts/retry_failed_playbook_from_elk.py --playbook-dir . --inventory inventory/hosts.ini --ansible-config /mnt/c/etna/Quantum\ Motors/group-1071489/ansible/ansible.cfg

Preuve attendue:

- script identifie un playbook en echec depuis ELK et relance la commande ansible-playbook correspondante.

---

## 11) Justification des choix techno (consigne explicite)

| Composant | Choix | Justification |
|-----------|-------|---------------|
| Orchestrateur | Kubernetes (kubeadm 3 noeuds) | Standard de marche, ecosystem mature, deploiement blue/green natif via Service selector. |
| Reverse proxy / Ingress | Traefik | Ingress controller cloud-native, configuration declarative via Ingress, support natif blue/green via patch de Service. |
| Build d image en CI | Kaniko | Build d image OCI sans demon Docker dans le runner, compatible Kubernetes-as-runner, plus securise. |
| Registry | GitLab Container Registry interne | Auto-heberge sur la VM GitLab, pas de dependance externe, credentials geres par CI_REGISTRY_USER/PASSWORD. |
| Base de donnees | MariaDB | Compatible MySQL utilise par Prisma, OSS, support standard StatefulSet/PVC. |
| Persistance | PV NFS / hostPath | Configuration simple sur cluster bare-metal 3 noeuds. NFS si dispo, sinon local-path provisioner. |
| Collecte logs | Fluent-bit (DaemonSet) + Loki | DaemonSet pour collecte par node, Loki pour stockage leger et label-based. |
| Observabilite bonus | Elasticsearch + Kibana | Demande explicite consigne bonus, indexation full-text + dashboards. |
| Scan securite | Trivy | OSS, scan source + image, integration GitLab native via image officielle. |
| CI/CD | GitLab CI + Runners Docker executor | Auto-heberge, integration avec registry, runners enregistres via Ansible role. |
| Test backend | Jest + service MariaDB | Framework deja present, tests unitaires sur Service layer. |
| Test frontend | tsc --noEmit + next build | Validation type stricte (strict:true) + compilation Next.js comme test smoke. |

---

## 12) Check final soutenance

- [ ] Section 0: prereqs OK (cluster, runners, hosts).
- [ ] Section 1: 2 runners online.
- [ ] Section 2: pipeline preprod + pipeline main (flow complet) green dans GitLab UI.
- [ ] Section 2: alternance blue/green visible apres 2 deploiements main consecutifs.
- [ ] Section 2.4: rollback manuel demontre.
- [ ] Section 3: front=200 et api=200 via curl Host header.
- [ ] Section 4: fluent-bit + loki Running.
- [ ] Section 5: verify_persistence.yml PASSED.
- [ ] Bonus 6 a 9 valides.
- [ ] Super bonus section 10 valide.
- [ ] Captures d ecran rangees (pipelines, kubectl, curl, Kibana dashboard, relance script, alternance selector).
