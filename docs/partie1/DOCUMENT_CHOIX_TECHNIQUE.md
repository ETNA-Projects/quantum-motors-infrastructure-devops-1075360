# DOCUMENT_CHOIX_TECHNIQUE - Quantum Motors SPE-CLO5

Date : 2026-05-03

## Objet

La consigne de l’Étape 0-bis impose de justifier chaque décision technologique non imposée. Ce document formalise ces arbitrages avec une approche d’ingénierie : solution retenue, alternatives étudiées, critères de choix, compromis assumés et impacts sur la maintenance.

L’objectif n’est pas de lister des outils, mais de démontrer la cohérence d’une architecture complète dans un contexte contraint (4 VMs Debian 12, 4 Go RAM par VM, pipeline CI/CD avec déploiement blue/green, observabilité et bonus ELK).

## 1. Périmètre - imposé vs libre

### 1.1 Imposé par la consigne

Sont explicitement imposés : Traefik comme reverse proxy, persistance BDD, accessibilité par domaine (`front.quantum.local`), deux runners minimum, pipeline avec passage par preprod avant prod, et bonus ELK avec callback Ansible.

### 1.2 Imposé par le projet fourni

Le code existant fixe déjà plusieurs choix : backend Node.js/Express/TypeScript/Prisma, frontend Next.js 13, base compatible MySQL, outillage backend Jest et build TypeScript.

### 1.3 Choix libres documentés ici

Les décisions d’architecture réellement arbitrées concernent l’orchestrateur, le runtime de conteneurs, le CNI, la stratégie CI/CD, la méthode de build d’images, la persistance, les outils d’observabilité, la sécurité et les procédures de reprise.

## 2. Infrastructure de base

### 2.1 Orchestrateur : Kubernetes (kubeadm) plutôt que Docker Swarm

Kubernetes a été retenu parce qu’il permet de modéliser proprement la séparation preprod/prod, la bascule blue/green, la gestion déclarative des déploiements et la reprise sur incident, tout en s’appuyant sur des mécanismes standards (Deployments, Services, Ingress, namespaces). Docker Swarm aurait offert une mise en route plus rapide, mais avec un cadre plus limité pour démontrer une chaîne de promotion complète et industrialisable.

Le choix de `kubeadm` est cohérent avec l’environnement ETNA : il donne un contrôle fin de l’installation sur des VMs imposées, sans dépendre d’un cloud managé. C’est également un choix valorisant en soutenance, car il démontre des compétences attendues en contexte DevOps actuel.

### 2.2 Runtime : containerd plutôt que Docker Engine pour les pods

Containerd est le runtime CRI naturel pour Kubernetes depuis la fin de Dockershim. Il réduit les couches techniques, simplifie l’intégration kubelet et conserve une bonne stabilité opérationnelle. Docker reste installé sur VM1 pour les runners CI, mais il est découplé du runtime Kubernetes afin de séparer clairement exécution applicative et exécution des jobs de pipeline.

### 2.3 CNI : Flannel plutôt que Calico ou Cilium

Flannel a été choisi pour son excellent compromis simplicité/fiabilité/consommation mémoire dans un cluster pédagogique à ressources limitées. L’installation est rapide, le fonctionnement est prévisible et la charge système reste faible, ce qui était prioritaire pour garantir la stabilité globale.

Calico et Cilium ont été évalués et reconnus comme très solides pour des besoins avancés (politiques réseau fines, observabilité eBPF, sécurité inter-namespace plus poussée). Ils n’ont pas été retenus à ce stade car ils introduisent plus de complexité et de coût d’exploitation que nécessaire pour les objectifs du module. La trajectoire d’évolution vers ces solutions reste clairement ouverte.

### 2.4 Configuration management : Ansible

Ansible a été retenu pour son mode agentless, son idempotence et sa capacité à couvrir l’ensemble du cycle (bootstrap, déploiement applicatif, observabilité, maintenance, reprise). Ce choix est renforcé par le bonus callback ELK, naturellement aligné avec l’écosystème Ansible.

## 3. CI/CD

### 3.1 GitLab CE auto-hébergé

L’auto-hébergement GitLab sur VM4 permet de maîtriser complètement la chaîne CI/CD (runners, registry, variables, historique des jobs) dans un environnement fermé. Cette décision améliore l’autonomie de l’équipe et rend la démonstration reproductible sans dépendance externe.

### 3.2 Registry GitLab intégré

Le registry natif GitLab simplifie l’authentification et la traçabilité des images en exploitant directement les variables CI standard. Cette intégration réduit la complexité opérationnelle par rapport à un composant séparé de type Harbor.

### 3.3 Runners Docker executor sur VM1

Les runners Docker sur VM1 offrent une exécution rapide, maîtrisée et compatible avec la stratégie de build choisie. Le montage `docker.sock` facilite certains scénarios CI (services de tests, interactions conteneurs) au prix d’un compromis sécurité connu et documenté. Ce compromis est assumé et encadré pour le contexte académique.

### 3.4 Build d’images avec Kaniko

Kaniko évite le mode `--privileged` des approches Docker-in-Docker et pousse directement au registry. Ce choix renforce la sécurité d’exécution CI tout en restant compatible avec des Dockerfiles standards.

### 3.5 Authentification pull : Deploy Token durable

L’usage d’un Deploy Token long-lived pour le secret `gitlab-registry` évite les échecs de pull après expiration des `CI_JOB_TOKEN`. Ce choix fiabilise les redémarrages hors pipeline et améliore la robustesse des opérations en exploitation.

## 4. Pipelines applicatifs

### 4.1 Modèle de branches : `preprod` puis `main`

Le pipeline respecte une logique de promotion stricte : validation en préproduction avant passage en production. Cette discipline réduit les risques de bascule non maîtrisée et répond exactement à la séquence demandée dans la consigne.

### 4.2 Blue/green alternant

L’alternance réelle des slots (`blue` / `green`) a été choisie pour conserver en permanence un environnement précédent immédiatement réactivable. Ce design réduit fortement le temps de rollback et améliore la qualité de démonstration en situation de soutenance.

### 4.3 Tests fonctionnels ciblés et significatifs

Le backend est validé par `/health` avec connexion Prisma/BDD effective, et le frontend par contrôle de rendu HTML. Cette stratégie privilégie des vérifications rapides, robustes et exploitables à chaque pipeline, sans surcharger les ressources disponibles.

### 4.4 Tests unitaires backend avec MariaDB de job

La solution retenue s’appuie sur un réseau Docker dédié par job afin d’assurer une connectivité propre entre conteneur de test et base MariaDB éphémère. Cette approche résout proprement les limites observées avec certains montages réseau implicites.

### 4.5 Tests frontend basés sur compilation stricte

Le couple `tsc --noEmit` + `next build` fournit une validation fiable des types, imports, pages et contraintes SSR. Dans le cadre du projet, cela constitue une couverture pertinente des régressions fréquentes sans alourdir inutilement la CI.

## 5. Containerisation des applications

### 5.1 Backend : multi-stage Node 20 Alpine + Prisma compatible musl

Le Dockerfile multi-stage réduit la taille finale et isole clairement build/runtime. Le ciblage Prisma `linux-musl-openssl-3.0.x` garantit la compatibilité binaire avec Alpine et évite les erreurs de librairies au runtime.

### 5.2 Frontend : Next.js standalone

Le mode standalone réduit fortement la taille d’image et accélère les déploiements sur cluster. Ce choix a un impact direct sur la stabilité du cluster en limitant les risques de saturation disque et de latence de pull.

### 5.3 Init container Prisma avec gestion P3005

L’init container applique `prisma migrate deploy` avec gestion contrôlée du cas P3005 pour les bases déjà initialisées. Cette stratégie est idempotente, non destructive et adaptée à des environnements où l’historique SQL initial existe déjà.

## 6. Reverse proxy et exposition

### 6.1 Traefik en Ingress Controller

Traefik est intégré au modèle Kubernetes Ingress pour conserver une configuration déclarative et versionnée. Cette approche aligne le routage avec les manifests applicatifs et évite les dérives de configuration hors Git.

### 6.2 NodePort plutôt que LoadBalancer cloud

NodePort est cohérent avec l’absence de load balancer managé dans l’environnement ETNA. Le service reste accessible, traçable et simple à maintenir dans le périmètre du module.

### 6.3 Routage host-based

Le routage par domaine (`front.quantum.local`, `api.quantum.local`) clarifie la séparation frontend/backend et simplifie l’exploitation fonctionnelle (tests, Postman, démonstration).

## 7. Persistance et stockage

### 7.1 NFS

NFS a été retenu pour sa simplicité de mise en œuvre, sa reproductibilité et sa pertinence immédiate pour garantir la persistance MariaDB entre redémarrages et rescheduling de pods.

### 7.2 PV/PVC statiques

Des PV/PVC manuels ont été choisis car le périmètre reste limité à deux environnements stables (`preprod`, `prod`). Ce choix garde une excellente lisibilité opérationnelle et évite une couche de provisionnement dynamique non indispensable à ce stade.

### 7.3 MariaDB

MariaDB est pleinement compatible avec le schéma Prisma existant (`provider = "mysql"`), tout en restant alignée avec les besoins du projet et les scripts SQL déjà disponibles.

## 8. Observabilité

### 8.1 Fluent Bit

Fluent Bit en DaemonSet collecte les logs des nœuds avec une empreinte légère et une excellente capacité de routage multi-destination.

### 8.2 Loki

Loki est utilisé pour le suivi rapide des logs techniques avec un coût d’indexation réduit. Il complète efficacement l’approche ELK demandée en bonus.

### 8.3 Elasticsearch + Kibana (bonus)

Le déploiement ELK permet de centraliser, filtrer et visualiser les événements de déploiement et d’exploitation dans des tableaux de bord lisibles.

### 8.4 Callback Ansible personnalisé

Le callback Python personnalisé structure les événements d’exécution Ansible (`ok`, `failed`, `stats`) dans un format exploitable immédiatement sous Kibana, ce qui renforce la traçabilité de l’exploitation.

## 9. Sécurité

### 9.1 Trivy

Trivy couvre scan source, secrets, IaC et images dans les pipelines. La stratégie actuelle privilégie la visibilité continue et la remontée systématique des vulnérabilités.

### 9.2 SonarQube

SonarQube est intégré en mode non bloquant pour préserver la fluidité opérationnelle dans les contraintes mémoire actuelles, tout en préparant une montée en exigence sur la qualité de code.

### 9.3 Secrets Kubernetes natifs

La gestion actuelle des secrets est documentée et maîtrisée. Une évolution vers Sealed Secrets/Vault est prévue pour renforcer le niveau de sécurité sur une cible de production élargie.

### 9.4 Ansible Vault

Ansible Vault protège les informations sensibles nécessaires aux opérations d’administration et de déploiement.

## 10. Optimisations liées au contexte ETNA (4 Go RAM)

Les optimisations appliquées (flags Kaniko low-memory, image frontend standalone, délais de rollout ajustés, rétention d’historique réduite, tuning GitLab) forment un ensemble cohérent. Elles permettent de maintenir un niveau de stabilité élevé tout en conservant les pratiques attendues en environnement professionnel.

## 11. Décisions opérationnelles

Les playbooks de nettoyage disque et de réparation storage runners sont des décisions d’exploitation structurantes : ils formalisent la reprise sur incidents réels et réduisent le risque d’interruption prolongée pendant les phases de déploiement.

Le rollback manuel en pipeline est conservé volontairement pour garder une validation humaine sur la bascule inverse. L’auto-recovery sur `ProgressDeadlineExceeded` améliore quant à lui la robustesse face aux états transitoires de déploiement.

## 12. Tableau de synthèse des compromis

| Choix | Gain principal | Compromis assumé |
| --- | --- | --- |
| Kubernetes (kubeadm) | Standard industriel, orchestration complète | Empreinte mémoire plus élevée |
| Flannel | Simplicité et faible coût ressources | Moins de fonctionnalités réseau avancées |
| GitLab CE auto-hébergé | Maîtrise complète CI/CD + registry | Tuning nécessaire sur VM contrainte |
| Kaniko | Build sécurisé sans mode privilégié | Performances variables selon charge |
| Blue/green alternant | Rollback immédiat et démonstrable | Deux slots maintenus simultanément |
| NFS | Persistance simple et fiable | Point de défaillance unique à adresser ensuite |

## 13. Conclusion - cohérence des choix

L’ensemble des décisions forme une architecture cohérente, argumentée et techniquement défendable. Le projet répond aux exigences de la consigne tout en démontrant une capacité d’adaptation aux contraintes réelles de ressources. Les choix effectués privilégient la fiabilité opérationnelle, la lisibilité de la chaîne de déploiement et la qualité de démonstration en soutenance.

La trajectoire d’amélioration est également claire : renforcement sécurité des secrets, montée en politique réseau, et durcissement progressif des contrôles qualité à mesure que les ressources d’exécution augmentent.
