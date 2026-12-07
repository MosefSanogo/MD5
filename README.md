# MD5 - Brute Force MD5 Distribué (Node.js + React)

> Dépôt : [MosefSanogo/MD5](https://github.com/MosefSanogo/MD5)

## Stack technique

| Service | Technologies |
|---|---|
| **master** | Express + `ws` + `dockerode` (`master/master.js`) |
| **slave** | Express + `crypto` dans un `worker_thread` (`slave/worker.js`) |
| **dude** (backend) | Express + `ws` + `dockerode` (`dude/server/index.js`) |
| **dude** (frontend) | React 18 + Vite (`dude/src/`), styles en CSS Modules |

### Variables d'environnement (optionnelles, valeurs par défaut = Docker Swarm)

| Service | Variable | Défaut |
|---|---|---|
| master | `SLAVE_URL` | `http://slave:5000` |
| master | `SLAVE_SERVICE` | `md5_slave` |
| dude | `MASTER_WS` | `ws://master:3000` |
| dude | `MASTER_HTTP` | `http://master:4000` |

### Lancer en local sans Docker (développement)

```bash
(cd slave && npm install && npm start)                                    # port 5000
(cd master && npm install && SLAVE_URL=http://localhost:5000 npm start)    # ports 3000 / 4000
cd dude && npm install && npm run build
MASTER_WS=ws://localhost:3000 MASTER_HTTP=http://localhost:4000 npm start  # http://localhost:8080
# Hot reload du front React : npm run dev (proxy /api et /ws vers :8080)
```

## Description

Ce projet implémente un système distribué de brute force MD5 utilisant Docker Swarm avec :
- **Master** : Orchestrateur WebSocket (port 3000) et API HTTP (port 4000)
- **Slaves** : Workers en charge du brute force des hashes
- **Dude** : Client de vérification qui teste le système et génère un rapport

## Architecture

```
Master (port 3000: WebSocket, 4000: HTTP)
  ├── Gère les connexions WebSocket
  ├── Route les requêtes de recherche aux slaves
  └── Orchestre l'auto-scaling des slaves
  
Slaves (x2 par défaut)
  └── Reçoivent les hashes via HTTP
  └── Effectuent le brute force (max 4 caractères: a-z, A-Z, 0-9)
  └── Retournent les résultats au master
  
Dude (Checker)
  └── Se connecte en tant que client
  └── Envoie des hashes à chercher
  └── Génère un rapport dans /app/output/
```

## Lancer le projet

### 1. Initialisez Docker Swarm (si ce n'est pas déjà fait)
```bash
docker swarm init
```

### 2. Construisez les images
```bash
git clone https://github.com/MosefSanogo/MD5.git
cd MD5

# Master
docker build -t md5-master ./master

# Slaves
docker build -t md5-slave ./slave

# Dude (Checker)
docker build -t md5-dude ./dude
```

### 3. Déployez la stack
```bash
docker stack deploy -c infra/docker-stack.yml md5
```

### 4. Vérifiez le déploiement
```bash
docker stack services md5
docker service ls
```

### 5. Consultez les logs
```bash
# Master
docker service logs md5_master -f

# Slaves
docker service logs md5_slave -f

# Checker
docker service logs md5_dude -f
```

## Utiliser l'application Dude

L'application Dude fournit une interface web complète pour interagir avec le système :

**Accès : http://localhost:8085**

### Fonctionnalités

#### 1. Soumission Manuelle
- Entrez un hash MD5 et soumettez-le pour brute force
- Visualisez les statistiques en temps réel :
  - **Total** : nombre de hashes envoyés
  - **Trouvés** : hashes cassés avec succès
  - **En cours** : hashes en attente de résultat
  - **Durée moy.** : temps moyen de traitement

#### 2. Mode Automatique (Stepper)
Soumettez une liste de hashes avec un délai configurable et trois modes d'envoi :

- **Mode Gentil 🐢** : Délai x2 (envoi lent et régulier pour ne pas surcharger)
- **Mode Normal ⚡** : Délai standard (équilibre entre performance et stabilité)
- **Mode Agressif 🔥** : Délai ÷2 (envoi rapide pour tester les performances)

Configuration :
- Collez une liste de hashes (un par ligne)
- Configurez le délai entre chaque soumission (en secondes)
- Sélectionnez le mode d'envoi
- Démarrez/arrêtez le traitement

#### 3. Mode Agressif (Stress Test)
Génère et envoie automatiquement des hashes aléatoires :
- Crée des mots aléatoires (alphabet : a-z, A-Z, 0-9)
- Hash ces mots en MD5
- Envoie les hashes au cluster
- Utile pour tester les performances et la résilience

Configuration :
- **Intervalle d'envoi** : délai entre chaque hash (en secondes)
- **Durée du test** : durée totale du test (en secondes)

#### 4. Tableau de Résultats
- Affiche tous les hashes soumis avec leur statut
- Indique le résultat du brute force s'il a été trouvé
- Montre la durée de traitement pour chaque hash
- Rafraîchissement automatique toutes les 2 secondes

#### 5. État du Cluster
- Visualise l'état des services Docker Swarm
- Affiche le nombre de réplicas par service
- Montre l'état des nœuds du cluster
- Rafraîchissement automatique toutes les 5 secondes

#### 6. Table de Connaissance
- Tous les résultats trouvés sont conservés dans l'interface
- Historique complet de toutes les soumissions
- Possibilité d'effacer l'historique

## URLs d'accès

- **Interface Web Dude** : http://localhost:8085
- **API Master (HTTP)** : http://localhost:4000
- **WebSocket** : ws://localhost:3000
- **Health Check** : http://localhost:4000/health
- **Submit Hash** : POST http://localhost:4000/submit avec `{"hash": "..."}`

## Tester manuellement

### Via l'API HTTP
```bash
# Soumettre un hash (mot de passe: "password")
curl -X POST http://localhost:4000/submit \
  -H "Content-Type: application/json" \
  -d '{"hash":"bc7339e35ab33789ade87cdefb9e157f"}'

# Vérifier l'état
curl http://localhost:4000/
```

### Exemples de hashes MD5 à tester (max 4 caractères)
```
098f6bcd4621d373cade4e832627b4f6  → test (4 car.)
0cc175b9c0f1b6a831c399e269772661  → a (1 car.)
e10adc3949ba59abbe56e057f20f883e  → 123456 (non trouvé - 6 car.)
5d41402abc4b2a76b9719d911017c592  → hello (non trouvé - 5 car.)
```

## Arrêter le projet
```bash
docker stack rm md5
```

## Format des messages WebSocket

### Client → Master
```
client              # Identification du client
search HASH START END  # Rechercher un hash (START-END optionnels)
exit                # Quitter
```

### Master → Client
```
found HASH RESULT   # Hash trouvé avec le mot de passe
notfound HASH      # Hash non trouvé
```

## Notes

- **Limite de brute force : 4 caractères maximum** (alphabet: a-z, A-Z, 0-9)
- Les slaves s'auto-scallent à 3 réplicas si plus de 2 hashes sont en file d'attente
- Timeout de traitement : 60 secondes par hash
- Les résultats sont stockés en JSON dans le volume `hash_output`
- Le checker (`dude`) lance automatiquement la vérification et génère un rapport

## Apercu de l'interface Dude
![Dude Interface](MD5_Dude_Interface.png)

## Auteur
- Mohamed Sanogo