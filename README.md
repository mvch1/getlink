# 🚆 Mission Manche : mode « Traversée sous la Manche »

Compagnon de voyage pour les familles à bord du Shuttle : billet, infos pratiques, météo d'arrivée, cartes postales et jeux.
**Il continue de fonctionner quand la connexion coupe ou se dégrade.**

## Lancer l'application

Le mode hors connexion (Service Worker) nécessite une adresse `http://`, pas un double-clic sur le fichier.

```bash
cd tunnel
python -m http.server 8080
```
Puis ouvrir **http://localhost:8080** (sur PC, ou sur téléphone via l'IP du PC sur le même Wi-Fi).

Après une première ouverture avec réseau, l'appli est enregistrée : elle se rouvre même **sans Internet**.

## Scénario de démo pour le jury (≈ 3 min)

1. Vitesse **« Démo (≈ 2 min) »**, puis **▶ Démarrer la traversée**.
2. Minute 2 : 🇬🇧 **contrôle britannique**, l'interface passe en anglais.
3. Minute 4 : 📶 **réseau faible**, bandeau orange et mise à jour météo en pause.
4. Minute 5 : 🌑 **entrée dans le tunnel**, mode sombre, lumières qui défilent, réseau coupé.
5. Pendant le tunnel : écrire une **carte postale**. Elle est mise en attente ⏳.
6. Minute 10 : 🌊 **remous**, l'écran tremble (et le téléphone vibre).
7. Minute 13 : 🎲 **pause en famille**, la fenêtre propose quiz, défi bilingue ou chasse au trésor.
8. Minute 30 : ☀️ **sortie du tunnel**, puis réseau rétabli. La carte part **toute seule** ✅.
9. Minute 35 : 🏁 **arrivée** et badge « Explorateur ».

Bonus : **couper vraiment le Wi-Fi** pendant la démo. L'appli le détecte (`offline`) et continue de fonctionner.
Le trajet **Folkestone → Calais** montre l'événement 🇫🇷 « Retour côté français ».

## Comment ça marche

| Source d'événement | Technique |
|---|---|
| Chronologie de la traversée | `setInterval` + liste `[minute, événement]` (`js/app.js`, `TIMELINES`) |
| Vraie coupure réseau | événements `online` / `offline` du navigateur |

Les deux sources appellent **une seule fonction**, `applyEvent()`. Elle modifie l'interface (classes CSS `tunnel` et `shake`, langue) et affiche un **message clair**.

**Hors connexion :**
- `sw.js` met tous les fichiers en cache (cache d'abord) ;
- `localStorage` garde le billet, la progression du trajet (reprise après rechargement), les scores, les badges, la météo et les cartes ;
- **file d'attente** : les cartes postales écrites sans réseau partent automatiquement au retour de la connexion ;
- **mode dégradé** (réseau faible) : seules les données essentielles sont échangées, et la météo affiche l'heure de sa dernière mise à jour.

## Fichiers

```
index.html            structure de la page
css/style.css         thèmes jour / tunnel, animations
js/i18n.js            tous les textes FR / EN
js/data.js            quiz, mots, chasse au trésor
js/app.js             logique : événements, réseau, jeux, cartes
sw.js                 cache hors connexion
manifest.webmanifest  installation sur l'écran d'accueil
```

## À brancher pour un vrai déploiement
- L'envoi des cartes postales est **simulé** (pas de serveur). Remplacer le `setTimeout` de `sendCards()` par un `fetch()` vers votre API.
- Le billet est un **billet de démonstration**.
- Météo réelle via l'API gratuite Open-Meteo (sans clé).
# getlink
