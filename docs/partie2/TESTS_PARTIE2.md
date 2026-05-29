# Tests Partie 2 — Monitoring Quantum Motors

> Protocole de test pas à pas pour valider la stack monitoring **avant** la soutenance.
> Suit la grille de notation Partie 2 : on prouve **chaque critère** par une commande ou un screenshot.

Trois niveaux :

1. **Niveau 1 — Tests locaux** (sans VM, sur le poste qui contient le repo)
2. **Niveau 2 — Déploiement** (Ansible vers les VMs ETNA)
3. **Niveau 3 — Validation fonctionnelle** (depuis un navigateur + kubectl sur VM1)

---

## NIVEAU 1 — Tests locaux (sans VM)

Objectif : valider que les fichiers sont syntaxiquement et structurellement corrects avant de toucher au cluster.

### 1.1 Vérifier que les YAML Kubernetes parsent

```bash
cd /chemin/vers/group-1071489

python3 - <<'PY'
import yaml, json, sys
files = [
    "k8s/observability/monitoring.yml",
    "k8s/observability/grafana.yml",
    "k8s/observability/grafana-dashboards.yml",
    "k8s/observability/uptime-kuma.yml",
    "k8s/observability/ingress.yml",
    "k8s/observability/logging.yml",
    "k8s/observability/elk.yml",
]
for f in files:
    with open(f) as fh:
        docs = [d for d in yaml.safe_load_all(fh) if d]
    kinds = [d.get("kind") for d in docs]
    print(f"{f:55s} -> {len(docs)} docs : {', '.join(kinds)}")
PY
```

**Preuve attendue** : 7 lignes affichées, chacune listant les `kind` Kubernetes (ServiceAccount, Deployment, Service, ConfigMap, etc.).

### 1.2 Vérifier que les dashboards Grafana sont du JSON valide

```bash
python3 - <<'PY'
import yaml, json
with open("k8s/observability/grafana-dashboards.yml") as fh:
    docs = [d for d in yaml.safe_load_all(fh) if d]
for d in docs:
    name = d["metadata"]["name"]
    for key, val in d.get("data", {}).items():
        obj = json.loads(val)
        print(f"{name}/{key}: {len(obj.get('panels', []))} panels, title={obj['title']!r}")
PY
```

**Preuve attendue** :

```
grafana-dashboard-nodes/nodes.json: 8 panels, title='Cluster Nodes Resources'
grafana-dashboard-apps/apps.json:   9 panels, title='Applications & Cluster Health'
grafana-dashboard-logs/logs.json:   5 panels, title='Application Logs'
```

### 1.3 Vérifier la syntaxe des playbooks/rôle Ansible

Depuis le dossier `ansible/` :

```bash
cd ansible

# Syntaxe playbook principal
ansible-playbook --syntax-check infrastructure.yml -i inventory/hosts.ini --vault-password-file ~/.vault_pass

# Syntaxe playbook gitlab (export NFS modifié)
ansible-playbook --syntax-check gitlab.yml -i inventory/hosts.ini --vault-password-file ~/.vault_pass
```

**Preuve attendue** : `playbook: infrastructure.yml` et `playbook: gitlab.yml` sans erreur.

### 1.4 Lister les fichiers Partie 2

```bash
ls -la k8s/observability/ ansible/roles/monitoring/{tasks,defaults}/
ls -la ARCHITECTURE_MICROSERVICES_PARTIE2.md PRESENTATION_PARTIE2.md TESTS_PARTIE2.md
```

**Preuve attendue** : tous les fichiers présents.

---

## NIVEAU 2 — Déploiement sur le cluster ETNA

### 2.1 Pré-requis

- [ ] Les 4 VMs ETNA sont allumées et accessibles.
- [ ] `ssh ansible@172.16.248.235` fonctionne (clé déjà déployée).
- [ ] Le fichier `~/.vault_pass` existe sur le poste Ansible.

Vérifier la connectivité :

```bash
cd ansible
ANSIBLE_HOST_KEY_CHECKING=False ansible all -m ping \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass
```

**Preuve** : 4 VMs répondent `pong`.

### 2.2 Mise à jour des exports NFS (ajout `/srv/nfs/monitoring`)

Le rôle `install_gitlab` a été enrichi pour exporter `/srv/nfs/monitoring` sur VM4 (nécessaire pour la persistance Uptime Kuma).

```bash
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook gitlab.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass --tags nfs
```

> Si la balise `--tags nfs` n'existe pas, lance le playbook complet : il est idempotent.

**Preuve** sur VM4 :

```bash
ssh ansible@172.16.248.240 "cat /etc/exports | grep monitoring && ls -ld /srv/nfs/monitoring"
```

Doit afficher la ligne d'export et le directory `drwxr-xr-x nobody nogroup`.

### 2.3 Déploiement de la stack monitoring

```bash
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook infrastructure.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass
```

**Durée** : ~5-8 min sur cluster déjà en place (la Phase 4 monitoring ne touche que le master).

Le run doit afficher en fin d'exécution un debug avec les URLs et la liste des services :

```
==========================================================
Stack monitoring déployée dans le namespace observability.
...
kubectl get svc -n observability :
NAME                  TYPE        ...
grafana               NodePort    ...
prometheus            ClusterIP   ...
uptime-kuma           NodePort    ...
loki                  ClusterIP   ...
elasticsearch         NodePort    ...
kibana                NodePort    ...
node-exporter         ClusterIP   ...
kube-state-metrics    ClusterIP   ...
==========================================================
```

### 2.4 Test d'idempotence (CRITIQUE selon la consigne)

Re-jouer le même playbook sans rien modifier :

```bash
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook infrastructure.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass
```

**Preuve attendue** : `PLAY RECAP` final doit montrer **`changed=0`** (ou très peu) sur la Phase 4 monitoring. Aucun pod n'est détruit.

```bash
ssh ansible@172.16.248.235 "kubectl get pods -n observability -o wide"
```

Les `AGE` ne sont pas remis à 0 — preuve que rien n'a été recréé.

---

## NIVEAU 3 — Validation fonctionnelle

### 3.1 État de la stack (kubectl)

```bash
ssh ansible@172.16.248.235

# Tous les pods Running
kubectl get pods -n observability

# Résultat attendu :
# prometheus-xxx                  1/1 Running
# grafana-xxx                     1/1 Running
# uptime-kuma-xxx                 1/1 Running
# loki-xxx                        1/1 Running
# fluent-bit-xxx (DaemonSet x3)   1/1 Running x3
# elasticsearch-xxx               1/1 Running
# kibana-xxx                      1/1 Running
# node-exporter-xxx (DaemonSet x3) 1/1 Running x3
# kube-state-metrics-xxx          1/1 Running

# Services exposés
kubectl get svc -n observability

# Ingress Traefik
kubectl get ingress -n observability
```

### 3.2 Critère 1 — Outil de monitoring en IaC sur le cluster (2 pts)

**Test** : vérifier que Prometheus scrape bien les targets attendues.

Depuis le poste local (ou n'importe quel poste sur le réseau ETNA) :

```
http://172.16.248.235:30300/explore   # alternative via Grafana
```

OU directement :

```bash
ssh ansible@172.16.248.235
kubectl -n observability port-forward svc/prometheus 9090:9090 &
curl -s http://localhost:9090/api/v1/targets | python3 -c "
import sys, json
data = json.load(sys.stdin)['data']['activeTargets']
ok = sum(1 for t in data if t['health']=='up')
ko = sum(1 for t in data if t['health']!='up')
print(f'Targets UP : {ok}')
print(f'Targets KO : {ko}')
for t in data:
    print(f'  - {t[\"labels\"].get(\"job\")} : {t[\"health\"]}  scrape_url={t[\"scrapeUrl\"]}')
"
```

**Preuve attendue** : on voit au minimum les jobs :

- `prometheus` (lui-même)
- `kubernetes-nodes-cadvisor`
- `kubernetes-nodes-kubelet`
- `node-exporter` (3 cibles, une par node)
- `kube-state-metrics`
- `traefik`

au moins **5 jobs UP**.

### 3.3 Critère 2 — Page status non-tech à la GitHub Status (2 pts)

**Test 1** : page accessible sans login.

Ouvrir dans un navigateur :

- `http://172.16.248.235:30310` ou `http://status.172.16.248.235.nip.io:32080`

**Preuve** : page Uptime Kuma s'affiche.

**Test 2** : setup initial (à faire **une seule fois**).

1. Créer le compte admin (formulaire affiché au premier accès).
2. Onglet "Add New Monitor" — créer 5 monitors HTTP :
   - **Quantum Front (prod)** → `http://frontend.prod.svc.cluster.local:4200` ou `http://172.16.248.235:32080` (NodePort Traefik) avec header `Host: front.quantum.local`
   - **Quantum API (prod)** → `http://172.16.248.235:32080` Host `api.quantum.local` path `/health`
   - **Quantum Front (preprod)** → idem avec Host `preprod.front.quantum.local`
   - **Quantum API (preprod)** → idem avec Host `preprod.api.quantum.local` path `/health`
   - **Traefik Ingress** → `http://172.16.248.235:32088` (dashboard Traefik)
3. Aller sur "Status Pages" → "New Status Page" :
   - Slug : `quantum-motors`
   - Titre : `Quantum Motors Platform`
   - Cocher "Public" et sélectionner les 5 monitors.
4. Vérifier l'URL publique : `http://172.16.248.235:30310/status/quantum-motors` — accessible **sans login**, donne un visuel synthétique.

**Preuve attendue (screenshot pour la soutenance)** : page publique avec liste de services en vert (UP) ou rouge (DOWN) + courbes uptime 24h/7j/30j.

### 3.4 Critère 3 — Dashboard technique (logs + nodes) (2 pts)

**Test** : Grafana montre les 3 dashboards pré-chargés.

1. Ouvrir `http://172.16.248.235:30300` ou `http://grafana.172.16.248.235.nip.io:32080`.
2. Login : `admin` / `quantum2026`.
3. Menu gauche → "Dashboards" → dossier "**Quantum Motors**".

**Preuve attendue** : 3 dashboards listés.

| Dashboard                     | Vérification                                                                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cluster Nodes Resources       | Stat panels en haut affichent des chiffres (Nodes Ready = 3, CPU Usage en %, Memory Usage en %). Les 4 timeseries (CPU/Mem/Disk/Net per node) montrent **3 courbes** (une par VM). |
| Applications & Cluster Health | Tableau "État des Deployments par namespace" liste au moins backend / frontend / mariadb pour prod et preprod. Top 5 pods CPU/Mem affichent des courbes.                           |
| Application Logs              | "Volume de logs par namespace" affiche des barres. Panels "Logs backend (prod)" et "Logs frontend (prod)" affichent des lignes de log en direct.                                   |

**Test réactif** : générer des logs et vérifier qu'ils apparaissent.

```bash
ssh ansible@172.16.248.235
kubectl -n prod logs deploy/backend --tail=10
# en parallèle dans le navigateur, le panel "Logs backend (prod)" doit afficher
# les mêmes lignes en moins de 10 secondes (délai Loki).
```

### 3.5 Critère 4 — UI claire (0.5 pt)

Vérifier visuellement :

- Les stat panels ont des couleurs (vert/orange/rouge selon thresholds).
- Les légendes sont en mode "table" et lisibles.
- Les titres des dashboards et panels sont en français ou explicites.
- Le dossier "Quantum Motors" regroupe bien les 3 dashboards.

### 3.6 Bonus — Historique des incidents (5 pts)

**Test scénarisé pour PROUVER le bonus** :

1. Sur Uptime Kuma, vérifier qu'un monitor sur backend prod est UP (vert).
2. Provoquer une coupure :

   ```bash
   ssh ansible@172.16.248.235
   kubectl -n prod scale deploy/backend --replicas=0
   ```

3. Attendre ~30 secondes (intervalle de check Uptime Kuma).
4. La status page doit basculer en rouge / orange. Un **incident est créé automatiquement** avec timestamp.
5. Restaurer :

   ```bash
   kubectl -n prod scale deploy/backend --replicas=1
   ```

6. Au bout de ~30 s, retour vert. **L'incident est fermé** mais reste visible dans l'historique.

**Preuve attendue (screenshot pour la soutenance)** :

- Status page avec un incident "Resolved" affichant durée, début, fin.
- Onglet "Incident History" liste l'événement.

> Faire ce test **avant la soutenance** pour avoir un historique non vide à montrer en démo.

### 3.7 Vérification idempotence Ansible (consigne explicite Quantum Motors)

```bash
cd ansible
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook infrastructure.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass 2>&1 | tail -30
```

**Preuve** : `PLAY RECAP` montre `changed=0` ou très peu (au pire des `kubectl apply` qui retournent `unchanged` mais ne modifient rien).

---

## Tableau de correspondance grille de notation / preuves

| Critère grille                          | Pts   | Comment prouver                                                                         | Section       |
| --------------------------------------- | ----- | --------------------------------------------------------------------------------------- | ------------- |
| Outil monitoring **en IaC** sur cluster | 2     | `kubectl get pods -n observability` + rôle Ansible `monitoring` + targets Prometheus UP | 3.2           |
| Status page **non-tech** GitHub-style   | 2     | URL publique Uptime Kuma + screenshot status page                                       | 3.3           |
| Dashboard **technique** (logs + nodes)  | 2     | Grafana > 3 dashboards Quantum Motors avec data                                         | 3.4           |
| UI claire                               | 0.5   | Visuel                                                                                  | 3.5           |
| Schéma architecture (5 briques)         | 4     | `ARCHITECTURE_MICROSERVICES_PARTIE2.md` § 2 + slide microservices                       | doc + slide 4 |
| Workflow + sécurité + découpage         | 2.5   | Doc § 4-5-6 + slides 4-5-6                                                              | doc + slides  |
| Justifications choix                    | 1     | Doc § 8 + slides 7                                                                      | doc + slide 7 |
| Plan présentation                       | 1     | `PRESENTATION_PARTIE2.md` plan                                                          | plan          |
| Timing 5-7 min                          | 1     | Répétition chronométrée                                                                 | répétition    |
| Implication 4 membres                   | 2     | Slide 9 + chacun parle                                                                  | slide 9       |
| Q/R cohérentes                          | 2     | `PRESENTATION_PARTIE2.md` Q/R préparé                                                   | doc           |
| **BONUS Historique incidents**          | **5** | Test 3.6 + screenshot incident history                                                  | 3.6           |

---

## Troubleshooting rapide

| Symptôme                                           | Cause probable                                 | Solution                                                                                          |
| -------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `kubectl get pods -n observability` : `Pending`    | Ressources insuffisantes (RAM/CPU) sur VMs     | `kubectl describe pod <nom>` puis `kubectl top nodes`                                             |
| Grafana : "No data" sur les dashboards             | Datasource UID mismatch ou Prometheus pas prêt | Settings > Data sources > Tester la connection                                                    |
| Uptime Kuma : `CrashLoopBackOff`                   | NFS `/srv/nfs/monitoring` inexistant           | Re-jouer `gitlab.yml` (crée le dir) puis `kubectl delete pod -n observability -l app=uptime-kuma` |
| Loki : pas de logs                                 | fluent-bit ne pousse pas                       | `kubectl -n observability logs ds/fluent-bit`                                                     |
| `monitoring.yml` apply fail                        | namespace `observability` absent               | Inclure `k8s/namespaces.yml` ou laisser le rôle le créer                                          |
| ingress `status.quantum.local` 404 ou pas de réponse | Hosts file pas configuré OU port `:32080` oublié | Vérifier `/etc/hosts`, et toujours préciser le port : `http://status.quantum.local:32080` ou `http://status.172.16.248.235.nip.io:32080` |
| Pods Prometheus / kube-state-metrics : `Forbidden` | RBAC pas appliqué                              | Re-jouer le playbook, le ClusterRole/Binding est dans `monitoring.yml`                            |

---

## Quick start (TL;DR)

```bash
# 1. Tests locaux
python3 -c "import yaml; [list(yaml.safe_load_all(open(f))) for f in ['k8s/observability/monitoring.yml','k8s/observability/grafana.yml','k8s/observability/grafana-dashboards.yml','k8s/observability/uptime-kuma.yml','k8s/observability/ingress.yml']]; print('YAML OK')"

# 2. Déploiement
cd ansible
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook gitlab.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook infrastructure.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass

# 3. Vérification
ssh ansible@172.16.248.235 "kubectl get pods -n observability"

# 4. Accès
# http://172.16.248.235:30310   Uptime Kuma (status non-tech + incidents)
# http://172.16.248.235:30300   Grafana    (admin / quantum2026)

# 5. Test bonus historique incident
ssh ansible@172.16.248.235 "kubectl -n prod scale deploy/backend --replicas=0"
# attendre 1 minute
ssh ansible@172.16.248.235 "kubectl -n prod scale deploy/backend --replicas=1"

# 6. Idempotence
cd ansible
ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook infrastructure.yml \
  -i inventory/hosts.ini --vault-password-file ~/.vault_pass
# attendu : changed=0 sur la Phase 4
```
