# Quantum Motors — Partie 2 : Architecture Microservices

> Document de soutenance. Sert de support aux slides « Présentation de la nouvelle architecture » et « Justification du découpage ».

---

## 1. Pourquoi changer ? Faiblesses de l'architecture actuelle

L'architecture livrée en Partie 1 répond aux besoins du **configurateur** (un site Next.js + une API Node.js + une base MariaDB derrière Traefik), mais elle ne répond plus aux nouveaux besoins de Quantum Motors.

| Nouveau besoin                                            | Limite de l'architecture actuelle                                                                                                |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Commande en ligne dans plusieurs points de vente**      | Aucun service de commande, aucun catalogue stock, aucune intégration POS.                                                        |
| **Comptes utilisateurs avec configurations sauvegardées** | Pas d'identité, pas d'auth, pas de persistance liée à un user.                                                                   |
| **Espace entreprise — gestion d'une flotte**              | Pas de notion d'organisation / multi-tenant.                                                                                     |
| **Planning d'entretien**                                  | Aucune brique calendrier / scheduling.                                                                                           |
| **Connexion au CRM (contact + commandes)**                | Le monolithe n'est pas isolé d'un changement CRM ; chaque évolution CRM toucherait toute l'API.                                  |
| **Multi-langues / multi-pays + forte affluence**          | Une API Node monolithique qui scale verticalement, base unique = goulot, pas de cache, pas de CDN, pas de répartition régionale. |
| **Données personnelles + paiement**                       | Pas de séparation des données sensibles, pas de Vault, pas d'audit centralisé.                                                   |
| **Amélioration continue / anticipation des bugs**         | Observabilité partielle (logs uniquement) ; pas de métriques, pas de traces, pas de status page.                                 |

Conclusion : on garde la chaîne CI/CD, le cluster Kubernetes et la stack d'observabilité, mais on **passe d'un monolithe applicatif à des microservices alignés sur les domaines métiers** (Domain-Driven Design).

---

## 2. Identification des domaines fonctionnels (briques)

Cinq briques fonctionnelles sont **imposées par le sujet**. Trois briques transverses sont ajoutées car elles sont indispensables dès qu'on quitte le monolithe.

### Briques métier (imposées par la consigne)

1. **Order** — commander un véhicule dans les différents points de vente (panier, paiement, statut commande, livraison).
2. **Configurator / Configuration** — gérer les configurations effectuées par l'utilisateur et les sauvegarder sur son compte (et reprendre une config plus tard).
3. **Fleet** — permettre aux entreprises de gérer la liste des véhicules dont elles disposent (immatriculation, conducteur affecté, documents).
4. **Maintenance** — planifier les entretiens (créneau atelier, rappel, historique).
5. **CRM Bridge** — connexion au CRM Quantum Motors pour les formulaires de contact et lors de la prise de commande (lead, opportunité, ticket support).

### Briques transverses (indispensables en microservices)

6. **Identity & Access** — authentification utilisateurs (B2C + B2B), gestion des rôles (client, gestionnaire de flotte, conseiller atelier, admin), tokens JWT.
7. **Catalog** — référentiel modèles, finitions, batteries, couleurs, prix par pays (utilisé par Configurator et Order). La logique de pricing (TVA, promos, disponibilité) est un **module interne** de ce service : même cycle de vie, même équipe, même base — pas un service séparé.
8. **Notification** — emails, SMS, push (confirmation de commande, rappel d'entretien, statut de livraison).

### Briques techniques

9. **API Gateway** (Traefik + plugin auth) — point d'entrée unique, terminaison TLS, rate-limiting, routing.
10. **Event Bus** (RabbitMQ ou Kafka) — découplage événementiel inter-services.
11. **Observability** — déjà en place (Prometheus, Grafana, Loki, Uptime Kuma).

---

## 3. Schéma d'architecture cible

> Important : le schéma ci-dessous est **applicatif** (découpage microservices + flux). Il n'inclut pas l'infrastructure (Kubernetes, VMs, ingress, etc.).

```mermaid
flowchart LR
  %% Légende : flèches pleines = sync (REST/gRPC) · pointillées = async (events)
  %% Chaque service possède sa propre base (database-per-service)

  classDef svc fill:#ffffff,stroke:#111827,stroke-width:1px,color:#111827;
  classDef ext fill:#f9fafb,stroke:#6b7280,stroke-width:1px,color:#111827,stroke-dasharray: 3 3;
  classDef data fill:#ffffff,stroke:#9ca3af,stroke-width:1px,color:#111827;
  classDef bus fill:#ffffff,stroke:#111827,stroke-width:1px,color:#111827,stroke-dasharray: 5 3;
  classDef cdn fill:#f0fdf4,stroke:#16a34a,stroke-width:1px,color:#111827;

  subgraph Channels["Canaux (Clients)"]
    Web["Web App / Configurateur"]:::ext
    POS["Point de vente (POS)"]:::ext
    B2B["Portail Entreprise (B2B)"]:::ext
    Mobile["App Mobile"]:::ext
  end

  CDN["CDN\nassets statiques · multi-région"]:::cdn

  subgraph Edge["Edge applicatif"]
    Gateway["API Gateway\n- Valide JWT · Rate limit · Routing"]:::svc
  end

  subgraph IdentityDomain["Identité & Accès"]
    Identity["Identity Service (OIDC)\n- Login/SSO · MFA · JWT · B2C+B2B"]:::svc
    UsersDB[("Users DB")]:::data
  end

  subgraph CatalogDomain["Catalogue & Référentiels"]
    Catalog["Catalog Service\n- Modèles/options/prix · i18n\n- Recherche · Pricing (module interne)"]:::svc
    CatalogDB[("Catalog DB")]:::data
    SearchIndex[("Search Index")]:::data
  end

  subgraph ConfigDomain["Configuration"]
    Configurator["Configurator Service\n- Sauvegarde/reprise configs"]:::svc
    ConfigDB[("Configs DB")]:::data
  end

  subgraph OrderDomain["Commande"]
    Order["Order Service\n- Panier · Statuts · Paiement · SLA fort"]:::svc
    OrdersDB[("Orders DB (ACID)")]:::data
    OrderCache[("Cache Redis")]:::data
  end

  subgraph FleetDomain["Entreprise / Flotte"]
    Fleet["Fleet Service\n- Véhicules · Affectations · Multi-tenant B2B"]:::svc
    FleetDB[("Fleet DB")]:::data
  end

  subgraph MaintenanceDomain["Maintenance"]
    Maintenance["Maintenance Service\n- RDV atelier · Rappels · Historique"]:::svc
    MaintDB[("Maintenance DB")]:::data
  end

  subgraph CRMDomain["CRM"]
    CRMBridge["CRM Bridge\n- Adaptateur · Retry/buffer\n- Isolation du changement CRM"]:::svc
  end

  subgraph NotificationDomain["Notifications"]
    Notification["Notification Service\n- Email/SMS · Templates · Retries"]:::svc
    NotifDB[("Notification DB")]:::data
  end

  subgraph Async["Asynchrone (événements)"]
    EventBus["Event Bus (RabbitMQ)\n- order.placed · config.saved\n- maintenance.scheduled · user.created"]:::bus
  end

  subgraph Externals["Systèmes externes"]
    CRM["CRM Externe\n(HubSpot/Salesforce)"]:::ext
    PSP["PSP Paiement\n(Stripe/Adyen)"]:::ext
    MailSMS["Provider Email/SMS"]:::ext
  end

  Web -->|"HTTPS (assets)"| CDN
  Web -->|"HTTPS Bearer JWT"| Gateway
  POS -->|"HTTPS Bearer JWT"| Gateway
  B2B -->|"HTTPS Bearer JWT"| Gateway
  Mobile -->|"HTTPS Bearer JWT"| Gateway

  Gateway -->|"OIDC login/refresh"| Identity
  Identity --> UsersDB

  Gateway -->|"REST/gRPC"| Catalog
  Gateway -->|"REST"| Configurator
  Gateway -->|"REST"| Order
  Gateway -->|"REST"| Fleet
  Gateway -->|"REST"| Maintenance
  Gateway -->|"REST"| CRMBridge

  Order -->|"valider prix/dispo"| Catalog
  Order -->|"vérifier identité/rôles"| Identity
  Configurator -->|"charger catalogue"| Catalog
  Maintenance -->|"vérifier véhicule"| Fleet

  Catalog --> CatalogDB
  Catalog --> SearchIndex
  Configurator --> ConfigDB
  Order --> OrdersDB
  Order --> OrderCache
  Fleet --> FleetDB
  Maintenance --> MaintDB
  Notification --> NotifDB

  CRMBridge -->|"HTTPS API key"| CRM
  Order -->|"HTTPS tokenisation"| PSP
  Notification -->|"HTTPS"| MailSMS

  Configurator -. "config.saved" .-> EventBus
  Order -. "order.placed / paid / cancelled" .-> EventBus
  Maintenance -. "maintenance.scheduled" .-> EventBus
  CRMBridge -. "contact.received" .-> EventBus
  Identity -. "user.created / user.deleted" .-> EventBus

  EventBus -. "subscribe" .-> Notification
  EventBus -. "subscribe" .-> CRMBridge
  EventBus -. "subscribe (B2B)" .-> Fleet
  EventBus -. "subscribe" .-> Maintenance
```

> Le schéma vectoriel est livré en `Schemav4-microservices.png` (pour les slides).

---

## 4. Workflow et flux de communication

### 4.1 Règles générales

- **Synchrone (requête / réponse)** : REST + JSON entre Gateway → service ; gRPC ou REST interne entre services qui ont besoin d'un retour immédiat (ex : `Order` interroge `Catalog` pour valider un prix).
- **Asynchrone (événements)** : RabbitMQ pour tout ce qui est notification, propagation et historique. Un service publie un événement, les autres s'abonnent. Cela évite le couplage temporel et améliore la résilience. Chaque queue dispose d'une **Dead Letter Queue (DLQ)** : un message dont la consommation échoue après N retries est redirigé vers la DLQ pour inspection sans bloquer le flux principal.
- **Database per service** : chaque microservice possède sa base. Aucun service ne lit la base d'un autre. Toute donnée partagée transite par API ou par événement.
- **Versioning d'API** : les endpoints publics sont versionnés par chemin (`/v1/orders`, `/v2/orders`). Une version reste supportée 6 mois après la publication de la suivante. Cela permet de faire évoluer un service sans casser les clients existants.

### 4.2 Trois scénarios de bout en bout

**A. L'utilisateur sauvegarde une configuration**

```
Browser ──HTTPS──► Gateway ──JWT──► Configurator
                                       │
                                       ├─REST──► Catalog (charge modèles/options en temps réel)
                                       ├─ POST /configurations (Postgres)
                                       └─ publish event "config.saved" → Event Bus
                                                                          │
                                                       Notification ◄─────┘ (email résumé)
```

**B. L'utilisateur passe commande dans un point de vente**

```
Browser ──► Gateway ──► Order ──REST──► Catalog (valide prix/dispo)
                          │
                          ├─REST──► Identity (vérifie compte client)
                          ├─REST──► Payment provider (HTTPS + Idempotency-Key header)
                          ├─ persist order (Postgres + Redis cache)          ← commit local
                          ├─ Outbox pattern : event "order.placed" écrit en DB atomiquement
                          └─ relay → Event Bus ─┐
                                                ├──► Notification (mail confirmation)
                                                ├──► CRM Bridge (création opportunité CRM)
                                                ├──► Fleet (si client B2B → ajout flotte)
                                                └──► Audit (trace commande)
```

> **Saga chorégraphiée** : si le paiement échoue après le commit Order, un event compensatoire `order.cancelled` est publié → Notification (mail échec), CRM Bridge (lead annulé), Catalog (stock libéré). Aucune transaction distribuée : chaque service compense localement.

**C. Planification d'un entretien**

```
Browser ──► Gateway ──► Maintenance ──REST──► Fleet (vérifie le véhicule appartient au user)
                            │
                            ├─ persist appointment (Postgres)
                            ├─ publish "maintenance.scheduled"
                            │       └──► Notification (rappel J-7, J-1)
                            └─ retourne créneau confirmé
```

### 4.3 Tableau récapitulatif des flux

| Source → Cible           | Protocole                        | Synchronie | Authentification      |
| ------------------------ | -------------------------------- | ---------- | --------------------- |
| Browser → Gateway        | HTTPS + cookie/Bearer JWT        | sync       | TLS + JWT             |
| Gateway → Service métier | HTTP interne (mTLS service mesh) | sync       | JWT propagé + mTLS    |
| Service ↔ Service        | REST/gRPC                        | sync       | mTLS + token interne  |
| Service → Event Bus      | AMQP                             | async      | identité service mesh |
| Service → CRM externe    | HTTPS REST                       | sync       | API Key (Vault)       |
| Service → Notification   | événement bus                    | async      | mTLS                  |
| Service → DB dédiée      | TCP                              | sync       | secret K8s/Vault      |

### 4.4 Patterns de résilience

| Pattern                | Où                                   | Pourquoi                                                                                                                                                             |
| ---------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Outbox pattern**     | Order, Maintenance, Configurator     | Garantit l'atomicité entre le commit DB et la publication d'event — si le bus tombe après le commit, le relay relit l'outbox et republié. Plus de perte silencieuse. |
| **Saga chorégraphiée** | Order → Payment → Notification       | Gère les transactions distribuées sans 2PC. Chaque service écoute les events et publie une compensation si son étape échoue (`order.cancelled`, `payment.refunded`). |
| **Dead Letter Queue**  | Toutes les queues RabbitMQ           | Les messages en échec après 3 retries sont routés vers une DLQ dédiée. Permet l'inspection/replay sans bloquer le flux principal.                                    |
| **Idempotency-Key**    | Order → PSP (Stripe/Adyen)           | Header obligatoire sur les appels paiement. En cas de retry réseau, le PSP renvoie le même résultat sans double débit.                                               |
| **Circuit breaker**    | Order → Catalog, Maintenance → Fleet | Si un service cible ne répond plus, le circuit s'ouvre et renvoie une réponse dégradée (prix en cache, erreur explicite) plutôt que de propager les timeouts.        |

---

## 5. Sécurité

### 5.1 Authentification utilisateur (B2C/B2B)

- **Identity Service = Keycloak** (open-source, OIDC standard). Un seul point de gestion des comptes, des rôles et des sessions.
- **Tokens JWT signés** (RS256). La clef publique est diffusée par OIDC discovery — chaque service la cache et valide les tokens en local, sans appel réseau systématique.
- **Rôles & scopes** : `customer`, `fleet_manager`, `service_advisor`, `admin`, propagés dans le JWT (`roles[]`, `org_id`).
- **Refresh tokens** stockés HttpOnly côté navigateur, session révocable côté Keycloak.
- **MFA** activable pour les rôles admin, fleet_manager et service_advisor (TOTP) — tout rôle accédant à des données clients est concerné.

### 5.2 Authentification API (machine-to-machine)

- **mTLS** entre tous les pods (service mesh — Linkerd retenu pour son empreinte légère, alternative : Istio).
- **API Keys** stockées dans **HashiCorp Vault** pour les intégrations sortantes (CRM, fournisseur de paiement, opérateurs SMS).
- **Rate limiting** au niveau de l'API Gateway : 100 req/min par IP non authentifiée, 600 req/min par utilisateur authentifié.
- **WAF** (plugin **Coraza** en Traefik — successeur CNCF de ModSecurity, actif et maintenu) sur les endpoints publics.

### 5.3 Données personnelles & PCI-DSS

- Aucune donnée bancaire n'est persistée côté Quantum Motors : redirection vers un PSP certifié PCI-DSS (Stripe, Adyen) avec tokenisation côté client.
- Les données personnelles sont **chiffrées au repos** (LUKS/dm-crypt au niveau volume Kubernetes — PVC chiffrés — + pgcrypto pour les colonnes sensibles) et **en transit** (mTLS interne, TLS public).
- Right-to-be-forgotten (RGPD) : un événement `user.deleted` purge les bases concernées (Order anonymise, Configurator supprime).
- **Vault** centralise tous les secrets ; aucun secret en clair dans Git.

### 5.4 Bord du cluster

- Traefik en Ingress Controller, certificats Let's Encrypt automatiques, redirection HTTP→HTTPS.
- **NetworkPolicies** Kubernetes : un pod Order ne peut joindre que `catalog`, `identity`, `payment-out`, `rabbitmq`, `orders-db`. Tout le reste est bloqué.

---

## 6. Justification du découpage (boundaries)

Le découpage suit la règle DDD : **une équipe → un domaine → un service → une base de données**.

| Service          | Pourquoi un service à part ?                                                                                                                                                                                                                                                                 | Coût d'un mauvais découpage                                                                                                           |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Identity**     | Cycle de vie radicalement différent (audit, conformité, MFA). Doit être réutilisable par toutes les apps.                                                                                                                                                                                    | Sécurité diluée, risque de fuite.                                                                                                     |
| **Catalog**      | Lecture massive (millions de visites/jour potentielles), peu d'écritures. Cache agressif Redis + Elasticsearch pour la recherche. Autonome pour scaler horizontalement à la demande. La logique pricing (TVA, promos) est un module interne : même équipe, même DB, aucun gain à l'extraire. | Goulot read-heavy en commun avec Order. Un service Pricing séparé créerait un appel réseau superflu pour chaque consultation de prix. |
| **Configurator** | Forte volumétrie d'écritures (chaque clic = mutation), faible criticité. Peut être déployé en eventual consistency.                                                                                                                                                                          | Bloque la base si fusionné avec Order.                                                                                                |
| **Order**        | Cœur transactionnel, exigence forte de cohérence (paiement, stock). SLA 99.95%, audit obligatoire.                                                                                                                                                                                           | Mélanger Order et Configurator empêcherait la garantie ACID nécessaire au paiement.                                                   |
| **Fleet**        | Modèle B2B avec multi-tenant (entreprise propriétaire). Données très différentes du B2C.                                                                                                                                                                                                     | Mélange B2B/B2C → règles d'autorisation explosives.                                                                                   |
| **Maintenance**  | Couplage fort calendrier/atelier, faible affluence, sensibilité géographique (un atelier = un pays).                                                                                                                                                                                         | Si fusionné, scalabilité bloquée par le calendrier.                                                                                   |
| **CRM Bridge**   | Adaptateur isolant un système externe, susceptible de changer (HubSpot → Salesforce).                                                                                                                                                                                                        | Sans isolation, chaque migration CRM = refonte de l'API.                                                                              |
| **Notification** | Pic d'envoi décorrelé (campagne marketing). Doit être absorbé sans impacter le reste.                                                                                                                                                                                                        | Saturation = blocage des commandes.                                                                                                   |

### Ce qui n'a **PAS** été découpé (volontaire)

- **Pas de service `Pricing` séparé.** La logique de prix (TVA par pays, promos, disponibilité) est un module interne de **Catalog** : même cycle de vie, même équipe, même base de données. L'extraire créerait un appel réseau synchrone supplémentaire à chaque consultation de prix sans apporter aucun gain de scalabilité ni d'isolement.
- **Pas de service séparé pour « panier ».** Le panier est un sous-domaine de **Order** : le sortir multiplie les appels réseau pour aucun gain de scalabilité.
- **Pas de service « Recherche » séparé.** La recherche est gérée par **Catalog** via Elasticsearch intégré.
- **Pas de service « Audit » fonctionnel séparé.** Les logs sont collectés par Loki + Elasticsearch via fluent-bit, suffisant pour les besoins actuels et évolutif sans nouveau service.

> **Règle d'or appliquée** : on découpe seulement quand il y a une raison technique (scalabilité, criticité différente, équipe différente, sensibilité aux changements externes). On ne découpe pas pour faire « beau ».

---

## 7. Réponses aux contraintes du sujet

### 7.1 Haute disponibilité (multi-pays / multi-langues)

- **Multi-region Kubernetes** : un cluster par grande zone (Europe, Amériques, Asie-Pacifique) + load balancer DNS géo-sensible (Cloudflare Load Balancing avec geo-steering, ou Route 53 latency-based routing).
- Catalog **i18n** : le contenu pays/langue est stocké en Elasticsearch indexé par locale.
- **Replication asynchrone** des bases via Postgres logical replication ou outil managed (RDS, Cloud SQL).
- **Stateless services** : tous les services métier sont sans état → tout est dans le datastore → réplicas K8s peuvent être détruits/recréés sans perte.
- **PodDisruptionBudgets** + **anti-affinity** sur les nodes : pas plus d'un réplica par node, on perd un node sans perdre le service.

### 7.2 Scalabilité & Performance (gestion des pics)

- **HPA (Horizontal Pod Autoscaler)** sur CPU et latence p95 pour Catalog, Order, Configurator.
- **CDN** devant les assets (images véhicules, JS bundles Next.js).
- **Cache Redis** sur Catalog et Order.
- **Sharding Elasticsearch** sur Catalog (recherche < 100ms même en pic).
- **Event-driven** : les écritures non critiques (analytics, notifications) ne ralentissent pas le chemin chaud.
- **Read replicas** Postgres pour les services lecture-intensives.

### 7.3 Fiabilité (anticipation des bugs)

- **Observabilité 360°** déjà en place :
  - **Métriques** Prometheus + dashboards Grafana (CPU, RAM, latence, erreurs 5xx).
  - **Logs** : logs pods via **Loki** (Fluent-bit) ; traçabilité des déploiements via **ELK** (index `ansible-logs` alimenté par callback Ansible).
  - **Status page** Uptime Kuma avec historique d'incidents (bonus).
  - **Tracing distribué** en cours de déploiement via OpenTelemetry → Grafana Tempo (instrumentation des services au fur et à mesure des livraisons).
- **CI/CD** GitLab avec preprod → prod, blue/green, tests fonctionnels.
- **Canary releases** par Traefik weighted routing pour limiter le blast radius.
- **Chaos engineering** ciblé (Chaos Mesh, à introduire après stabilisation).
- **Backup & DR** : snapshots PVC quotidiens + PITR Postgres (WAL shipping vers stockage objet S3-compatible). RPO cible : 15 min. RTO cible : 1 h. Restauration testée trimestriellement.

### 7.4 Sécurité (commande en ligne + données perso)

Voir section 5. Synthèse : OIDC + JWT, mTLS, NetworkPolicies, Vault, PSP PCI-DSS pour le paiement, audit centralisé.

---

## 8. Justification des choix techniques

| Choix                               | Pourquoi ?                                                                                                                                                                                                 | Alternatives écartées                                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Kubernetes** (déjà en place)      | Standard industriel pour orchestrer microservices, HPA natif, ecosystem mûr.                                                                                                                               | Nomad : moins répandu. Pure VMs : explosion de l'op.                            |
| **Traefik** (déjà en place)         | Ingress Controller K8s-natif, label-based config, dashboard, intégration metrics Prometheus.                                                                                                               | NGINX Ingress : config plus verbeuse pour cas avancés.                          |
| **Keycloak**                        | Open-source, OIDC standard, multi-tenant (realms par marque/pays), MFA inclus.                                                                                                                             | Auth0 : SaaS payant. Maison : risque sécurité énorme.                           |
| **RabbitMQ**                        | Simple à opérer, latence faible, suffisant à notre charge initiale. AMQP large support.                                                                                                                    | Kafka : surdimensionné tant qu'on ne fait pas de stream analytics.              |
| **Postgres (per service)**          | ACID, mature, JSONB flexible, extensions clés : pgcrypto (chiffrement colonne), pgvector (features ML futures), postgis (géolocalisation ateliers). Meilleure observabilité native via pg_stat_statements. | MariaDB déjà en place mais ecosystème K8s et extensions avancées moins matures. |
| **Redis**                           | Cache + sessions + locks distribués.                                                                                                                                                                       | Memcached : moins de fonctionnalités.                                           |
| **Elasticsearch**                   | Recherche full-text multilingue, analytics ad-hoc.                                                                                                                                                         | Algolia : SaaS payant à fort volume.                                            |
| **Linkerd**                         | Service mesh light, mTLS automatique, faible empreinte mémoire.                                                                                                                                            | Istio : très puissant mais lourd à opérer.                                      |
| **HashiCorp Vault**                 | Standard de gestion de secrets, intégration K8s native (Vault Agent injector).                                                                                                                             | Sealed Secrets : OK pour bootstrap mais pas pour rotation dynamique.            |
| **Prometheus + Grafana** (Partie 2) | Standard CNCF, scrape model adapté à K8s, exporters partout.                                                                                                                                               | Datadog : SaaS payant.                                                          |
| **Uptime Kuma** (Partie 2)          | Open-source, status page publique + historique incidents intégré (couvre le bonus 5 pts). UI claire.                                                                                                       | Cachet : moins maintenu. Statuspage.io : SaaS payant.                           |
| **Loki** (déjà en place)            | Logs « low-cost », labels alignés Prometheus, intégration Grafana directe.                                                                                                                                 | ELK reste pour les besoins d'analytics avancée.                                 |
| **Ansible** (déjà en place)         | Idempotent, agentless, déjà maîtrisé par l'équipe.                                                                                                                                                         | Terraform : complémentaire mais pas substitut sur la config.                    |

> **Note licences open-source à connaître** : Redis est passé en RSALv2/SSPL (mars 2024) — fork drop-in : **Valkey** (Linux Foundation). Elasticsearch est en SSPL depuis 2021 — fork : **OpenSearch** (AWS). HashiCorp Vault est en BSL depuis 2023 — fork : **OpenBao** (Linux Foundation). Ces outils restent utilisables, mais notre plan B est d'adopter le fork LF correspondant si la contrainte de licence devient bloquante.

---

## 9. Trajectoire de mise en œuvre

| Phase                      | Contenu                                                  | Durée indicative |
| -------------------------- | -------------------------------------------------------- | ---------------- |
| Phase 1 (déjà fait)        | Cluster K8s + CI/CD + monolithe configurateur.           | livré            |
| Phase 2 (cette soutenance) | Stack monitoring complète + maquette de l'archi cible.   | livré            |
| Phase 3                    | Sortir Identity (Keycloak) + API Gateway durci.          | 4 semaines       |
| Phase 4                    | Extraire Catalog et Configurator du monolithe.           | 6 semaines       |
| Phase 5                    | Order + paiement + CRM Bridge + Notification.            | 8 semaines       |
| Phase 6                    | Fleet + Maintenance (offre B2B).                         | 6 semaines       |
| Phase 7                    | Multi-region + service mesh complet + chaos engineering. | 8 semaines       |

---

## 10. Synthèse des avantages microservices pour Quantum Motors

- **Scaler ce qui doit scaler** : Catalog en pic Black Friday sans toucher à Maintenance.
- **Déployer indépendamment** : une équipe peut livrer Configurator sans bloquer Order.
- **Échouer indépendamment** : une panne CRM ne bloque pas la prise de commande (le CRM Bridge bufferise les leads).
- **Choisir la bonne techno par service** : Postgres + Elastic pour Catalog, Redis pour Order cache, etc.
- **Sécurité granulaire** : isoler les données sensibles (Identity / Payment / Order) dans leurs périmètres.
- **Internationalisation native** : Catalog i18n + multi-region cluster.
- **Amélioration continue** : observabilité par service → on détecte un service qui dérive avant que ça impacte les autres.
