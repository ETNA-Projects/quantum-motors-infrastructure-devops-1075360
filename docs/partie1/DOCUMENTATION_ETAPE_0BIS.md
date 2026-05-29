# SPE-CLO5 - Quantum Motors - Documentation continue Étape 0-bis

Date du snapshot technique : 2026-05-03

## 1. Objet

Ce document est la référence opérationnelle du projet. Il suit l’évolution réelle de l’infrastructure et formalise les décisions techniques prises pendant la mise en œuvre. Son objectif est de permettre à un tiers de comprendre l’architecture, de reproduire les déploiements et de vérifier les critères de validation attendus.

Dans cette version, l’accent est mis sur trois points : une justification détaillée des choix structurants, une rédaction en paragraphes argumentés et une présentation soignée en français.

## 2. Résumé exécutif

| Exigence | Statut | Preuve | Conclusion |
| --- | --- | --- | --- |
| Persistance BDD NFS après restart/rebuild | Validé | `verify_persistence.yml` passe en `preprod` et `prod`; PV/PVC en `Bound` | La persistance MariaDB est effective |
| Accès via Traefik sur `front.quantum.local` | Validé | `kubectl get ingress -A` + résolution DNS interne sur VM4 (`dig @172.16.248.240 front.quantum.local`) + `curl http://front.quantum.local:32080/` -> `200` | Le routage host-based est opérationnel et le nom est résolu sans modification de `/etc/hosts` côté client |
| Collecte centralisée des logs | Validé | `fluent-bit` DaemonSet prêt, Loki et ELK en fonctionnement | Les logs sont exploitables pour l’observabilité |
| Pipeline CI/CD preprod + main (blue/green alternant) | Validé | Chaîne `test -> build -> security -> deploy_preprod -> validate_preprod -> detect_slot -> deploy_green -> validate_green -> switch_traffic` | Le flux demandé est respecté de bout en bout |
| Tests fonctionnels backend/frontend | Validé | `/health` côté API + contrôle de rendu HTML côté front | Le service est validé avant bascule |
| Bonus sécurité CI (Trivy) | Validé | `scan-source` et `scan-image` exécutés sur backend et frontend | Couverture sécurité active |
| Bonus ELK + callback Ansible | Validé | `elk.yml`, index `ansible-logs` alimenté | Les événements de déploiement sont traçables |

## 3. Architecture actuelle

### 3.1 Inventaire des VMs

L’infrastructure repose sur quatre VMs avec séparation claire des rôles. VM1 héberge le control plane Kubernetes et les runners Docker GitLab. VM2 et VM3 hébergent les workloads applicatifs comme workers Kubernetes. VM4 reste dédiée aux services de support (GitLab CE, registry, NFS), ce qui évite de coupler les briques de pilotage avec le plan d’exécution applicatif.

### 3.2 Namespaces Kubernetes

Les environnements sont segmentés par namespace pour matérialiser le flux de promotion et isoler les usages : `preprod` et `prod` pour les applications, `traefik` pour l’entrée réseau, `observability` pour la journalisation et la visualisation. Cette organisation simplifie l’exploitation quotidienne et rend les vérifications de conformité plus lisibles lors de la soutenance.

### 3.3 Topologie des pipelines

La branche `preprod` s’arrête volontairement après validation fonctionnelle de préproduction. La branche `main` enchaîne obligatoirement la préproduction puis la production avec bascule blue/green. Ce choix garantit que la mise en production n’est jamais découplée de la validation préalable sur un environnement intermédiaire.

## 4. Journal des évolutions significatives

| Date | Évolution | Fichiers principaux |
| --- | --- | --- |
| 2026-03-23 | Base infrastructure Kubernetes/Ansible + observabilité + routage | `ansible/infrastructure.yml`, `k8s/traefik/traefik.yml`, `k8s/observability/logging.yml` |
| 2026-04-07 | Bootstrap utilisateur commun `ansible` | `ansible/bootstrap_common_user.yml`, `ansible/inventory/hosts.ini` |
| 2026-04-12 | Première version des pipelines blue/green backend/frontend | `clo5-backend-master/.gitlab-ci.yml`, `clo5-front-main/.gitlab-ci.yml` |
| 2026-04-13 | Tuning mémoire GitLab CE sur VM 4 Go | `ansible/roles/install_gitlab/**` |
| 2026-04-13 | Durcissement du test de persistance MariaDB | `ansible/verify_persistence.yml` |
| 2026-04-13 | Intégration ELK + callback Ansible + script de relance | `k8s/observability/elk.yml`, `ansible/callback_plugins/elk_callback.py`, `ansible/scripts/retry_failed_playbook_from_elk.py` |
| 2026-05-02 | Refonte pipeline : flux linéaire `main` + alternance blue/green réelle | `.gitlab-ci.yml` backend et frontend |
| 2026-05-02 | Tests unitaires backend via réseau Docker dédié | `clo5-backend-master/.gitlab-ci.yml` |
| 2026-05-02 | Tests frontend basés sur `tsc --noEmit` + `next build` | `clo5-front-main/.gitlab-ci.yml` |
| 2026-05-02 | Init container Prisma avec baseline P3005 automatisée | `k8s/preprod/backend.yml`, `k8s/prod/backend.yml` |
| 2026-05-02 | Optimisation image front (`output: 'standalone'`) | `clo5-front-main/next.config.js`, `clo5-front-main/Dockerfile` |
| 2026-05-02 | Résilience déploiement (`progressDeadlineSeconds`, `revisionHistoryLimit`) | `k8s/{preprod,prod}/{backend,frontend}.yml` |
| 2026-05-03 | Consolidation de la documentation technique | `DOCUMENTATION_ETAPE_0BIS.md`, `DOCUMENT_CHOIX_TECHNIQUE.md` |
| 2026-05-04 | DNS interne dnsmasq sur VM4 pour `*.quantum.local` (suppression du hack `/etc/hosts`) | `ansible/dns.yml`, `ansible/roles/dns/**` |
| 2026-05-04 | Ajout d’ingress publics `*.172.16.248.235.nip.io` pour démo zéro-config sur tout poste | `k8s/prod/ingress.yml`, `k8s/preprod/ingress.yml` |

## 5. Choix d’architecture et justifications

Le projet suit une logique de production progressive : chaque choix technique est évalué au regard de la consigne, des ressources ETNA (4 Go RAM par VM) et de la nécessité d’obtenir un pipeline fiable, démontrable et maintenable. Les décisions ci-dessous sont donc structurantes et pleinement assumées.

Kubernetes a été retenu plutôt que Docker Swarm car il permet de couvrir le niveau d’exigence attendu sur l’orchestration moderne : gestion déclarative des déploiements, séparation stricte des environnements, mécanismes natifs de rollback, intégration de l’ingress et exploitation facilitée par l’écosystème (Helm, observabilité, RBAC). Docker Swarm est plus simple à initialiser, mais il offre un cadre moins riche pour formaliser un cycle de promotion preprod/prod avec la même finesse de pilotage. Dans le cadre d’une soutenance technique, Kubernetes permet aussi de démontrer des compétences directement transférables aux environnements professionnels.

Le choix de Flannel comme CNI est cohérent avec les contraintes de capacité. Calico et Cilium apportent des fonctionnalités réseau avancées très pertinentes à grande échelle, notamment sur les politiques réseau fines et l’observabilité eBPF. En revanche, ces options sont plus coûteuses en complexité et en ressources mémoire pour un cluster pédagogique à trois nœuds workers. Flannel a été retenu car il répond au besoin principal avec une intégration rapide, stable et légère, tout en conservant une trajectoire d’évolution possible vers Calico ou Cilium si les exigences d’isolation réseau deviennent plus poussées.

La séparation entre VMs applicatives (VM1-VM3) et VM de support (VM4) sécurise l’exploitation. Elle évite qu’un incident sur les workloads métiers impacte directement le service GitLab, la registry ou le stockage NFS. Cette séparation améliore la résilience opérationnelle et facilite l’analyse d’incident en distinguant nettement les plans de contrôle, de données et de livraison.

Le blue/green alternant a été privilégié en production car il conserve en permanence un slot sain immédiatement réactivable. Ce mode réduit fortement le temps de retour arrière, ce qui est déterminant dans un contexte de démonstration live où la continuité de service et la rapidité de récupération doivent être explicites.

## 6. Procédures de déploiement

### 6.1 Prérequis opérateur

L’exécution se fait depuis WSL avec Ansible, une clé SSH valide et un fichier `~/.vault_pass`. Ce socle commun garantit des déploiements reproductibles sans dépendre d’un poste spécifique.

### 6.2 Bootstrap

```bash
cd /mnt/c/etna/Quantum\ Motors/group-1071489/ansible
ANSIBLE_CONFIG=/mnt/c/etna/Quantum\ Motors/group-1071489/ansible/ansible.cfg \
ansible-playbook -i inventory/hosts.ini bootstrap_common_user.yml
```

### 6.3 Déploiement GitLab + NFS (VM4)

```bash
cd /mnt/c/etna/Quantum\ Motors/group-1071489/ansible
ANSIBLE_CONFIG=/mnt/c/etna/Quantum\ Motors/group-1071489/ansible/ansible.cfg \
ansible-playbook -i inventory/hosts.ini gitlab.yml
```

### 6.4 Déploiement runners (VM1)

```bash
cd /mnt/c/etna/Quantum\ Motors/group-1071489/ansible
ANSIBLE_CONFIG=/mnt/c/etna/Quantum\ Motors/group-1071489/ansible/ansible.cfg \
ansible-playbook -i inventory/hosts.ini runner.yml
```

### 6.5 Déploiement cluster + Traefik + observabilité

```bash
cd /mnt/c/etna/Quantum\ Motors/group-1071489/ansible
ANSIBLE_CONFIG=/mnt/c/etna/Quantum\ Motors/group-1071489/ansible/ansible.cfg \
ansible-playbook -i inventory/hosts.ini infrastructure.yml
```

`infrastructure.yml` applique les manifests Traefik, ingress prod/preprod, logging Fluent Bit/Loki et bonus ELK.

### 6.6 Déploiement du DNS interne (VM4)

Pour rendre les domaines `*.quantum.local` accessibles sans modifier le fichier `hosts` de chaque poste, un serveur `dnsmasq` est déployé sur VM4 et fait autorité sur la zone interne. Il écoute uniquement sur l’IP publique de la VM (`172.16.248.240`) afin de ne pas entrer en conflit avec `systemd-resolved` qui occupe le port 53 sur le loopback.

```bash
cd /mnt/c/etna/Quantum\ Motors/group-1071489/ansible
ANSIBLE_CONFIG=/mnt/c/etna/Quantum\ Motors/group-1071489/ansible/ansible.cfg \
ansible-playbook -i inventory/hosts.ini dns.yml
```

Vérification depuis n’importe quelle VM ou tout PC ayant accès au réseau ETNA :

```bash
dig +short @172.16.248.240 front.quantum.local
# Attendu : 172.16.248.235
```

Côté poste de démonstration, il suffit d’ajouter `172.16.248.240` comme serveur DNS sur la carte réseau active (Windows : *Paramètres → Réseau → Modifier les paramètres DNS*; Linux : `nmcli con mod <conn> ipv4.dns 172.16.248.240`; macOS : *Préférences Système → Réseau → Avancé → DNS*). Aucune modification de `/etc/hosts` n’est requise et la configuration est valable pour tous les sous-domaines de `quantum.local`.

### 6.7 Maintenance et reprise

En cas de `DiskPressure`, le playbook `cleanup_node_disk.yml` traite les artefacts qui encombrent les nœuds sans casser les couches nécessaires aux runners. En cas de corruption `containerd` côté runners, `repair_runner_storage.yml` rétablit l’état stable en redémarrant la chaîne Docker/containerd et en régénérant l’image helper.

## 7. Variables, secrets et dépendances inter-services

Le backend consomme des variables de configuration (`PORT`, `HOST`, `CORS_ORIGIN`, `CAR_SERVICE_IMAGE_URL`) via ConfigMap et des secrets (`DATABASE_URL`, `ADMIN_PASSWORD`) via Secret Kubernetes. Le frontend expose `NEXT_PUBLIC_API_URL` pour pointer vers l’API de l’environnement ciblé. Les pipelines s’appuient sur les variables GitLab CI et sur des variables de contrôle de sécurité (`TRIVY_SEVERITY`, `TRIVY_BLOCKING_SEVERITY`).

Le secret de pull d’image `gitlab-registry` est créé de manière pérenne à partir d’un Deploy Token GitLab, afin d’éviter les expirations du `CI_JOB_TOKEN` lors des redémarrages ultérieurs. Cette décision fiabilise les redéploiements hors pipeline.

Le chaînage des dépendances est explicite : frontend -> backend, backend -> MariaDB, MariaDB -> NFS, ingress Traefik -> services applicatifs, Fluent Bit -> Loki/Elasticsearch, runners -> daemon Docker VM1.

## 8. Éléments de validation

### 8.1 Persistance BDD

Le playbook `verify_persistence.yml` valide que les données écrites avant redémarrage restent présentes après redéploiement, en `preprod` comme en `prod`.

### 8.2 Accès réseau et routage

Traefik est déployé et les ingress host-based sont actifs. Deux modes d’accès cohabitent volontairement pour couvrir tous les contextes de démonstration :

- **Domaines internes `*.quantum.local`** : résolution assurée par le serveur `dnsmasq` hébergé sur VM4 (zone wildcard `quantum.local -> 172.16.248.235`). C’est le mode aligné sur la consigne et utilisable depuis tout poste configuré pour utiliser VM4 comme DNS.
- **Domaines publics `*.172.16.248.235.nip.io`** : résolution assurée par le service public `nip.io`, qui retourne directement l’IP encodée dans le sous-domaine. Aucun changement de configuration réseau n’est requis sur le poste client : tout PC disposant d’une connexion Internet et d’un accès au réseau ETNA peut ouvrir `http://front.172.16.248.235.nip.io:32080/` sans préparation.

Validation côté serveur : `dig @172.16.248.240 front.quantum.local` (interne) et `dig front.172.16.248.235.nip.io` (public). Validation côté client : `curl http://front.quantum.local:32080/` ou `curl http://front.172.16.248.235.nip.io:32080/`.

### 8.3 Observabilité

La collecte des logs applicatifs et systèmes est opérationnelle via Fluent Bit, avec double sortie Loki et Elasticsearch. Kibana exploite les index d’événements, dont les journaux d’exécution Ansible issus du callback personnalisé.

### 8.4 Chaîne CI/CD

Le flux de préproduction et de production suit l’enchaînement attendu. La production applique un blue/green alternant avec détection du slot inactif et bascule contrôlée du sélecteur de service.

## 9. Risques résiduels et trajectoire d’amélioration

Les secrets encore stockés en clair dans certains manifests constituent un axe d’amélioration prioritaire vers Sealed Secrets ou Vault. Le stockage NFS sur VM4 reste un point de défaillance unique, acceptable dans le cadre académique mais à faire évoluer vers une solution distribuée en contexte de production élargie. Enfin, l’activation future de politiques réseau plus strictes pourra justifier une migration CNI vers Calico ou Cilium.

## 10. Checklist de validation continue

- [x] Connectivité Ansible validée sur VM1/VM2/VM3/VM4
- [x] Déploiement GitLab, runners et infrastructure reproductible
- [x] Persistance MariaDB validée en preprod et prod
- [x] Routage Traefik et domaines applicatifs opérationnels
- [x] Pipelines conformes au flux imposé avec blue/green alternant
- [x] Sécurité CI (Trivy) et observabilité (Loki + ELK) actives

## 11. Documents de référence

- `DOCUMENT_CHOIX_TECHNIQUE.md` : justification détaillée des choix non imposés
- `README_CHECKLIST_DEMO.md` : préparation de la soutenance
- `README.md` : vue d’ensemble du projet
