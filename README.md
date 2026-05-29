# Quantum Motors — Infrastructure DevOps

## Documentation continue (Etape 0-bis)

La documentation technique vivante du projet est disponible ici:

- `DOCUMENTATION_ETAPE_0BIS.md`

Checklist de demonstration (pas a pas, preuves de fonctionnement):

- `README_CHECKLIST_DEMO.md`

## Partie 2 — Monitoring & Microservices

**Ce qui a été ajouté par rapport à la Partie 1**, déployé en IaC dans le namespace `observability` via le rôle Ansible idempotent `monitoring` (Phase 4 de `infrastructure.yml`) :

- **Prometheus + node-exporter + kube-state-metrics** — collecte des métriques cluster, nodes et applications.
- **Grafana** — _dashboard technique_ avec 3 tableaux de bord pré-provisionnés (`Cluster Nodes Resources`, `Applications & Cluster Health`, `Application Logs`).
- **Uptime Kuma** — _status page publique non-tech_ à la GitHub Status, avec **historique des incidents** persisté sur NFS (bonus).

URLs principales (réseau ETNA, **VPN ETNA requis**) :

| Outil                         | Public visé   | Via Ingress Traefik (port `:32080`)                                  | Direct NodePort                                     |
| ----------------------------- | ------------- | -------------------------------------------------------------------- | --------------------------------------------------- |
| **Status page** (Uptime Kuma) | Non-technique | `http://status.172.16.248.235.nip.io:32080/status/quantum-motors`    | `http://172.16.248.235:30310/status/quantum-motors` |
| **Dashboard** (Grafana)       | Technique     | `http://grafana.172.16.248.235.nip.io:32080` (`admin / quantum2026`) | `http://172.16.248.235:30300`                       |
| Prometheus UI                 | Technique     | `http://prometheus.172.16.248.235.nip.io:32080`                      | —                                                   |

> Le NodePort HTTP de Traefik est `32080` (Kubernetes interdit aux services NodePort d'écouter sur les ports privilégiés < 1024 par défaut). Le port doit donc apparaître dans l'URL si on passe par l'Ingress Traefik. Pour des URLs « jolies » sans le port, il faudrait soit un Load Balancer externe, soit `hostNetwork`/`hostPort` sur le pod Traefik (non fait ici car bare-metal ETNA).

Documents Partie 2 :

- `docs/partie2/ARCHITECTURE_MICROSERVICES_PARTIE2.md` — nouvelle architecture microservices, briques fonctionnelles, workflows, sécurité, justifications.
- `docs/partie2/PRESENTATION_PARTIE2.md` — plan de slides, schémas Mermaid, répartition des 4 membres, démo monitoring, Q/R préparées.
- `docs/partie2/TESTS_PARTIE2.md` — protocole de validation (déploiement, idempotence, preuves par critère du barème).

## Présentation du projet

Ce projet a pour objectif de moderniser l'infrastructure du configurateur de véhicules électriques de Quantum Motors. L'ancienne infrastructure reposait sur SVN et un serveur virtuel unique, présentant des limitations en termes de scalabilité, de sécurité et de collaboration.

La nouvelle infrastructure adopte une approche **DevOps** complète, reposant sur un cluster Kubernetes, une chaîne CI/CD automatisée via GitLab, et un provisionnement reproductible via Ansible.

---

## Architecture générale

L'infrastructure se compose de **4 machines virtuelles** :

| VM   | Rôle              | Contenu                                  |
| ---- | ----------------- | ---------------------------------------- |
| VM 1 | Master K8s        | Control Plane · Ingress Controller NGINX |
| VM 2 | Worker            | Nœud de calcul mutualisé                 |
| VM 3 | Worker            | Nœud de calcul mutualisé                 |
| VM 4 | GitLab · Stockage | GitLab CE · Docker Registry · NFS Server |

Les 3 premières VMs forment le **cluster Kubernetes**. La VM 4 est externe au cluster et héberge les services de support (GitLab et persistance des données).

---

## Caractéristiques des machines virtuelles

Chaque VM est provisionnée via **ETNA Cloud** avec les ressources suivantes :

| Ressource | Valeur                                 |
| --------- | -------------------------------------- |
| vCPU      | 2                                      |
| RAM       | 4 Go                                   |
| Stockage  | 50 Go                                  |
| Template  | `TIC-CLO5-VM(X)` (X = numéro de la VM) |

> **Organisation par groupe** : les ressources ETNA Cloud étant limitées par compte, chaque membre du groupe crée 1 ou 2 VMs. L'objectif est de disposer de 4 VMs opérationnelles au total.

---

## Provisionnement — Ansible

Le provisionnement de l'ensemble des VMs est réalisé depuis la **machine locale** de l'équipe, via des playbooks Ansible. Ansible n'est pas installé sur les VMs elles-mêmes.

Les playbooks prennent en charge :

- Installation de Docker sur toutes les VMs
- Installation et configuration de `kubeadm`, `kubelet`, `kubectl` sur les VMs du cluster
- Déploiement du plugin réseau **Flannel CNI**
- Configuration du NFS Server sur VM4
- Déploiement de GitLab CE sur VM4

```
Machine locale
    ├── ansible playbook ──► VM 1 (Master)
    ├── ansible playbook ──► VM 2 (Worker)
    ├── ansible playbook ──► VM 3 (Worker)
    └── ansible playbook ──► VM 4 (GitLab · NFS)
```

---

## Cluster Kubernetes

### Organisation des nœuds

Le cluster est composé de 3 nœuds :

- **VM 1 — Master** : héberge le Control Plane Kubernetes (kube-apiserver, scheduler, controller-manager, etcd) ainsi que l'Ingress Controller NGINX.
- **VM 2 — Worker** : nœud de calcul généraliste.
- **VM 3 — Worker** : nœud de calcul généraliste.

> Les workers ne sont pas assignés à un rôle ou environnement fixe. Kubernetes répartit dynamiquement les pods sur les nœuds disponibles selon les ressources disponibles, garantissant la mutualisation des ressources et la haute disponibilité.

### Séparation logique — Namespaces

La séparation des environnements et des services est réalisée via des **namespaces Kubernetes**, et non par une séparation physique des nœuds.

| Namespace       | Contenu                         |
| --------------- | ------------------------------- |
| `prod`          | Next.js · Node API              |
| `preprod`       | Next.js · Node API              |
| `ci-cd`         | GitLab Runners · Pipeline CI/CD |
| `observability` | SonarQube · Fluent-bit · Loki   |

### Ingress Controller

Le routage du trafic entrant est assuré par un **Ingress Controller NGINX** déployé sur VM1. Il route les requêtes selon l'URL :

| URL                                 | Destination         |
| ----------------------------------- | ------------------- |
| `configurateur.quantum.com`         | Namespace `prod`    |
| `preprod.configurateur.quantum.com` | Namespace `preprod` |

---

## Pile applicative

Chaque environnement (`prod` et `preprod`) contient les services suivants :

### Frontend — Next.js

- Application web du configurateur de véhicules
- Exposée via l'Ingress Controller sur le port 3000
- Communique avec le backend via REST

### Backend — Node API

- API REST développée en Node.js
- Gère la logique métier du configurateur (modèles, finitions, batteries, couleurs)
- Communique avec MariaDB via SQL

### Base de données — MariaDB

- Instance MariaDB par environnement (`prod` et `preprod`)
- Données persistées via des **PersistentVolumeClaims (PVC)** montés depuis le NFS Server hébergé sur VM4

---

## Persistance des données

La persistance des bases de données est assurée par un **NFS Server** hébergé sur VM4.

En cas de crash ou redémarrage d'un pod MariaDB, les données ne sont pas perdues : le pod est recréé et remonte automatiquement le volume NFS via son PVC.

```
MariaDB (pod dans le cluster)
    └── PersistentVolumeClaim
            └── PersistentVolume
                    └── NFS Server (VM 4)
```

---

## VM 4 — GitLab · Stockage

VM4 est externe au cluster Kubernetes. Elle héberge deux services critiques :

### GitLab CE + Docker Registry

- Instance GitLab auto-hébergée servant de dépôt de code source
- Docker Registry intégrée pour stocker les images Docker buildées par le pipeline
- Déclenche les pipelines CI/CD lors d'un `git push` sur une branche cible

### NFS Server

- Serveur de fichiers réseau utilisé comme backend de stockage pour les PersistentVolumes Kubernetes
- Assure la persistance des données MariaDB pour les namespaces `prod` et `preprod`

---

## Pipeline CI/CD

Le pipeline est déclenché automatiquement par un **commit poussé sur une branche précise** dans GitLab. Il s'exécute dans le namespace `ci-cd` du cluster via des **GitLab Runners** tournant en conteneurs Docker.

### Étapes du pipeline

```
git push
    └── GitLab détecte le push
            └── GitLab Runner (conteneur Docker, namespace ci-cd)
                    ├── Stage : build
                    │       └── docker build → push image vers Docker Registry (VM4)
                    │
                    ├── Stage : test
                    │       ├── Exécution des tests fonctionnels dans des conteneurs éphémères
                    │       └── Analyse qualité du code via SonarQube
                    │
                    └── Stage : deploy
                            └── kubectl apply → K8s Control Plane (VM1)
                                    └── Déploiement dans le namespace cible (prod ou preprod)
```

### GitLab Runners

- Les runners sont des **conteneurs Docker** déployés dans le namespace `ci-cd`
- Tous les tests d'intégration s'exécutent dans des conteneurs isolés et éphémères
- Le runner monte le socket Docker (`/var/run/docker.sock`) pour builder les images

---

## Observabilité

L'observabilité est répartie en **3 couches**, toutes déployées en IaC dans le namespace `observability`.

### Couche 1 — Logs (Fluent-bit + Loki) + traçabilité déploiements (ELK)

- **Fluent-bit** en DaemonSet : une instance par nœud, collecte les logs de tous les conteneurs.
- **Loki** : agrégation rapide, datasource Grafana directe.
- **Elasticsearch + Kibana** (bonus Partie 1) : analytics avancée et exploration historique.

### Couche 2 — Métriques (Prometheus + node-exporter + kube-state-metrics)

- **Prometheus** : scrape kubelet/cAdvisor + node-exporter + kube-state-metrics + Traefik. Rétention 7 jours.
- **node-exporter** en DaemonSet : métriques OS (CPU/RAM/Disk/Net) par nœud.
- **kube-state-metrics** : métriques objets Kubernetes (deployments, pods, restarts, ressources).

### Couche 3 — Visualisation et statut (Grafana + Uptime Kuma)

- **Grafana** : public technique. Datasources Prometheus + Loki auto-provisionnées. **3 dashboards livrés prêts à l'emploi** :
  - `Cluster Nodes Resources` — CPU, RAM, Disk, Network par node.
  - `Applications & Cluster Health` — état des deployments, restarts, top pods.
  - `Application Logs` — volume de logs, logs prod/preprod, détection d'erreurs (regex).
- **Uptime Kuma** : public **non-tech** + bonus. Status page « GitHub Status » avec historique d'incidents intégré, persistance NFS pour conserver les monitors et l'historique entre redémarrages.

### Analyse qualité — SonarQube

- Intégré dans le stage `test` du pipeline CI/CD.
- Analyse statique du code source à chaque pipeline (bugs, vulnérabilités, mauvaises pratiques).

### URLs d'accès (réseau ETNA)

> Traefik écoute sur le **NodePort `:32080`** (HTTP). Toute URL passant par l'Ingress doit donc inclure `:32080`. Sinon, utiliser le NodePort direct du service.

| Outil                  | Via Ingress (`:32080`)                  | nip.io (sans `/etc/hosts`)                      | Direct NodePort               |
| ---------------------- | --------------------------------------- | ----------------------------------------------- | ----------------------------- |
| Status page (non-tech) | `http://status.quantum.local:32080`     | `http://status.172.16.248.235.nip.io:32080`     | `http://172.16.248.235:30310` |
| Grafana (technique)    | `http://grafana.quantum.local:32080`    | `http://grafana.172.16.248.235.nip.io:32080`    | `http://172.16.248.235:30300` |
| Prometheus             | `http://prometheus.quantum.local:32080` | `http://prometheus.172.16.248.235.nip.io:32080` | —                             |
| Kibana                 | —                                       | —                                               | `http://172.16.248.235:30601` |
| Elasticsearch          | —                                       | —                                               | `http://172.16.248.235:30920` |
| SonarQube              | —                                       | —                                               | `http://172.16.248.235:30900` |

> Identifiants Grafana : `admin / quantum2026` (modifiables via le secret `grafana-admin`).

### Vérification rapide après déploiement

```bash
ssh ansible@172.16.248.235
kubectl get pods -n observability
# Prometheus, Grafana, Loki, Fluent-bit (DaemonSet), Elasticsearch, Kibana,
# Uptime Kuma, node-exporter (DaemonSet), kube-state-metrics  → tous Running

kubectl get svc -n observability
# liste des NodePort exposés ci-dessus
```

---

## Stack technique

| Technologie                | Usage                                        |
| -------------------------- | -------------------------------------------- |
| **Kubernetes**             | Orchestration des conteneurs                 |
| **Ansible**                | Provisionnement des VMs                      |
| **GitLab CE**              | Dépôt de code · Registry Docker              |
| **GitLab CI/CD**           | Intégration et déploiement continus          |
| **Docker**                 | Conteneurisation des services                |
| **NGINX Ingress**          | Routage du trafic HTTP                       |
| **Flannel CNI**            | Réseau inter-pods Kubernetes                 |
| **Next.js**                | Frontend du configurateur                    |
| **Node.js**                | API backend                                  |
| **MariaDB**                | Base de données relationnelle                |
| **NFS Server**             | Stockage persistant (PersistentVolumes)      |
| **Fluent-bit**             | Collecte de logs (DaemonSet)                 |
| **Loki**                   | Agrégation des logs                          |
| **Elasticsearch + Kibana** | Analytics et exploration des logs            |
| **Prometheus**             | Collecte de métriques (cluster, nodes, apps) |
| **node-exporter**          | Métriques OS par node (DaemonSet)            |
| **kube-state-metrics**     | Métriques objets Kubernetes                  |
| **Grafana**                | Dashboards techniques (logs + métriques)     |
| **Uptime Kuma**            | Status page non-tech + historique incidents  |
| **SonarQube**              | Analyse qualité du code                      |
| **ETNA Cloud**             | Hébergement des VMs                          |

---

## Schéma d'infrastructure

```
Machine locale (Ansible)
│
├──── ansible playbook ────────────────────────────────────────┐
│                                                              │
│  ┌─ VM 4 — GitLab · Stockage ──────────────────────┐         │
│  │  GitLab CE + Docker Registry                    │◄────────┘
│  │  NFS Server (PersistentVolumes)                 │
│  └─────────────────────────────────────────────────┘
│         │ déclenche          ▲ push image
│         ▼                   │
│  ┌─ Cluster Kubernetes ─────┼──────────────────────────────────────┐
│  │                          │                                      │
│  │  VM1 — Master            │  VM2 — Worker    VM3 — Worker        │
│  │  Ingress NGINX           │  (nœuds mutualisés, sans rôle fixe)  │
│  │  Control Plane           │                                      │
│  │                          │                                      │
│  │  ┌─ Namespace : ci-cd ───┼──┐  ┌─ Namespace : observability ─┐  │
│  │  │  GitLab Runners       │  │  │  SonarQube                  │  │
│  │  │  build → test → deploy│  │  │  Fluent-bit DaemonSet       │  │
│  │  └───────────────────────┘  │  │  Loki                       │  │
│  │                             │  └─────────────────────────────┘  │
│  │  ┌─ Namespace : prod ─────┐ │  ┌─ Namespace : preprod ───────┐  │
│  │  │  Next.js               │ │  │  Next.js                    │  │
│  │  │  Node API              │ │  │  Node API                   │  │
│  │  │  MariaDB ──PVC──► NFS  │ │  │  MariaDB ──PVC──► NFS       │  │
│  │  └─────────────────────── ┘ │  └─────────────────────────────┘  │
│  └─────────────────────────────────────────────────────────────────┘
│         ▲
└── Navigateur ──► Ingress NGINX ──► prod / preprod (selon URL)
```

---

## Flux principaux

### Flux utilisateur

```
Navigateur → Ingress NGINX → Namespace prod (configurateur.quantum.com)
                           → Namespace preprod (preprod.configurateur.quantum.com)
```

### Flux CI/CD

```
git push → GitLab → Runner → build → test (SonarQube) → deploy (kubectl apply)
```

### Flux de logs

```
Conteneurs → Fluent-bit (DaemonSet) → Loki
```

### Flux de persistance

```
Node API → MariaDB → PVC → NFS Server (VM4)
```

---

## Déploiement — Guide de A à Z

Ce guide décrit comment provisionner l'intégralité de l'infrastructure depuis zéro.

### Prérequis

**Système :** Windows avec WSL (Ubuntu/Debian) — Ansible ne tourne pas nativement sur Windows.

**Installer WSL si absent** (PowerShell en admin) :

```powershell
wsl --install
# Redémarrer le PC, puis ouvrir Ubuntu
```

**Installer Ansible et dépendances dans WSL :**

```bash
sudo apt update && sudo apt install -y python3-pip sshpass
pip3 install ansible
```

---

### 1. Cloner le dépôt

```bash
cd ~
git clone <URL_DU_DEPOT>
cd "Quantum Motors/group-1071489/ansible"
```

> Travailler depuis le répertoire `ansible/` pour tous les playbooks.

---

### 2. Générer et déployer les clés SSH

```bash
# Générer une clé dédiée
ssh-keygen -t ed25519 -f ~/.ssh/quantum_id -N ""

# Copier sur chaque VM (entrer le mot de passe SSH à la demande)
ssh-copy-id -o StrictHostKeyChecking=no -i ~/.ssh/quantum_id.pub charpe_m@172.16.248.235  # VM1
ssh-copy-id -o StrictHostKeyChecking=no -i ~/.ssh/quantum_id.pub charpe_m@172.16.248.100  # VM2
ssh-copy-id -o StrictHostKeyChecking=no -i ~/.ssh/quantum_id.pub doudea_l@172.16.249.4   # VM3
ssh-copy-id -o StrictHostKeyChecking=no -i ~/.ssh/quantum_id.pub jory_j@172.16.248.240   # VM4
```

---

### 3. Configurer Ansible Vault

Le fichier `inventory/group_vars/all/vault.yml` contient les mots de passe des VMs et les comptes GitLab. Il **doit être chiffré** avant tout commit.

**Chiffrer le vault :**

```bash
ansible-vault encrypt inventory/group_vars/all/vault.yml
# Choisir un mot de passe vault et le noter
```

**Créer le fichier de mot de passe vault local (jamais commité) :**

```bash
echo "ton_mot_de_passe_vault" > ~/.vault_pass
chmod 600 ~/.vault_pass
```

**Editer le vault ultérieurement :**

```bash
ansible-vault edit inventory/group_vars/all/vault.yml --vault-password-file ~/.vault_pass
```

---

### 4. Vérifier la connectivité

```bash
ANSIBLE_HOST_KEY_CHECKING=False ansible all -m ping \
  -i inventory/hosts.ini \
  --vault-password-file ~/.vault_pass
```

Les 4 VMs doivent répondre `pong`.

---

### 5. Créer l'utilisateur SSH commun (bootstrap automatique)

```bash
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook bootstrap_common_user.yml \
  -i inventory/hosts.ini \
  --vault-password-file ~/.vault_pass
```

Ce playbook :

- crée l'utilisateur `ansible` sur toutes les VMs
- installe la clé `~/.ssh/quantum_id.pub` pour cet utilisateur
- configure `sudo` sans mot de passe pour cet utilisateur
- sauvegarde l'inventaire initial dans `inventory/hosts.bootstrap.ini`
- bascule automatiquement `inventory/hosts.ini` vers l'utilisateur commun

Vérifier ensuite la connectivité avec l'utilisateur commun :

```bash
ANSIBLE_HOST_KEY_CHECKING=False ansible all -m ping \
  -i inventory/hosts.ini \
  --vault-password-file ~/.vault_pass
```

---

### 6. Déployer GitLab sur VM4

```bash
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook gitlab.yml \
  -i inventory/hosts.ini \
  --vault-password-file ~/.vault_pass
```

**Ce que ça fait :**

- Installe GitLab CE (omnibus) en bare-metal sur VM4
- Configure `gitlab.rb` : URL externe, Docker Registry, désactivation de la confirmation email
- Crée les comptes professeurs administrateurs (`rafina_d` avec `P@SSW0RD`)
- Installe et configure le NFS Server (`/srv/nfs/prod`, `/srv/nfs/preprod`)

**Durée estimée :** ~15 minutes (dont ~10 min pour `gitlab-ctl reconfigure`).

**Vérification :**

```
http://172.16.248.240  → Page de login GitLab
```

---

### 7. Déployer le cluster Kubernetes + SonarQube

```bash
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook infrastructure.yml \
  -i inventory/hosts.ini \
  --vault-password-file ~/.vault_pass
```

**Ce que ça fait (phases séquentielles) :**

| Phase | Hôtes       | Actions                                                                                            |
| ----- | ----------- | -------------------------------------------------------------------------------------------------- |
| 1a    | VM1+VM2+VM3 | Désactivation swap · Modules kernel · sysctl · containerd · kubeadm                                |
| 1b    | VM1         | `kubeadm init` · Flannel CNI · kubeconfig · token join                                             |
| 1c    | VM2+VM3     | `kubeadm join` (intégration au cluster)                                                            |
| 2     | VM1         | Installation Helm · Chart SonarQube                                                                |
| 3     | VM1         | Traefik Ingress Controller · Ingress prod/preprod                                                  |
| 4     | VM1         | Stack monitoring : Prometheus · Grafana · Uptime Kuma · Loki · ELK (idempotent, role `monitoring`) |

**Durée estimée :** ~25 minutes (premier run, monitoring inclus).

**Vérification depuis VM1 :**

```bash
ssh ansible@172.16.248.235
kubectl get nodes                        # VM1 (master), VM2, VM3 → Ready
kubectl get pods -n observability        # sonarqube + monitoring stack → Running
```

**Accès aux services déployés :**

```
http://172.16.248.235:30900  → SonarQube (login: admin / admin)
http://172.16.248.235:30300  → Grafana (login: admin / quantum2026)
http://172.16.248.235:30310  → Uptime Kuma (status page non-tech)

# avec /etc/hosts ou nip.io (port :32080 obligatoire car Traefik est en NodePort) :
http://status.172.16.248.235.nip.io:32080       → Status page Quantum Motors
http://grafana.172.16.248.235.nip.io:32080      → Dashboards Grafana
http://prometheus.172.16.248.235.nip.io:32080   → Prometheus UI
```

**Test rapide bonus — historique d'incidents (Uptime Kuma) :**

```bash
# 1) Récupérer le backend actif (blue ou green)
ACTIVE=$(ssh ansible@172.16.248.235 "kubectl -n prod get svc backend -o jsonpath='{.spec.selector.app}'")

# 2) Simuler un incident puis restaurer
ssh ansible@172.16.248.235 "kubectl -n prod scale deploy/$ACTIVE --replicas=0"
sleep 60
ssh ansible@172.16.248.235 "kubectl -n prod scale deploy/$ACTIVE --replicas=1"
```

Vérifier ensuite l'incident `Resolved` dans `http://status.quantum.local:32080/status/quantum-motors`.

---

### 8. Ré-exécution (idempotence)

Tous les playbooks sont **idempotents** — les relancer ne recrée pas ce qui existe déjà.

```bash
# Relancer uniquement GitLab
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook gitlab.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass

# Relancer uniquement l'infrastructure K8s
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook infrastructure.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass
```

---

### Résolution de problèmes courants

| Symptôme                                  | Cause probable                     | Solution                                                                     |
| ----------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------- |
| `provided hosts list is empty`            | ansible.cfg non trouvé             | Se placer dans le dossier `ansible/`                                         |
| `world writable directory` (WARNING)      | Dossier Windows monté dans WSL     | Warning ignorable, utiliser `-i inventory/hosts.ini` explicitement           |
| `Invalid/incorrect password` sur une VM   | sshpass + known_hosts en conflit   | `ssh-keygen -R <IP>` puis relancer                                           |
| `context deadline exceeded` (Helm)        | SonarQube met >10 min à démarrer   | Vérifier `kubectl get pods -n observability`, relancer si le pod est Running |
| `Namespace can't be blank` (GitLab rails) | API GitLab 17 — namespace manquant | `user.build_namespace` avant `save!` (déjà corrigé dans le rôle)             |
| VM3 UNREACHABLE intermittente             | Instabilité réseau de la VM        | Relancer le playbook, les tâches déjà faites sont ignorées                   |
