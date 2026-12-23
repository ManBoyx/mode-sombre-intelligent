**Français** · [English](README.en.md)

# Mode sombre intelligent 2

Assombrit les sites clairs en recalculant leurs couleurs, et se retire partout où il n'a rien à faire.
Tout est calculé dans le navigateur : ni IA, ni envoi de données.

## Installation
1. `chrome://extensions` : active le **Mode développeur**.
2. **Charger l'extension non empaquetée** et choisis ce dossier (ou ↻ si elle est déjà là).
3. Recharge les onglets déjà ouverts.

## Quand intervient-il ?
L'**Aiguilleur** pose ces questions dans l'ordre et s'arrête à la première réponse « oui » :

1. As-tu réglé ce site à la main ? Ton choix est appliqué.
2. Une autre extension gère-t-elle le thème ? Elle garde la main (**Voisins**).
3. Le site est-il déjà sombre, ou en train de le devenir ? Rien n'est modifié (**Constat**).
4. Sinon, la page est repeinte.

Voisins reconnus : Vitrail (marque `data-vitrail`), SpoPlus sur Spotify, Enhancer for YouTube si un thème est actif,
Dark Reader et Stylus. Pour en ajouter un : `TABLE_VOISINS` dans `commun.js`.

## Les trois moteurs
Le **Relais** contrôle le résultat à l'écran et passe au suivant si la page est encore claire, ou si elle prend plus de 8 secondes.

| Moteur | Méthode | Fichier |
|---|---|---|
| Principal | Lit les règles CSS du site et en pose une copie sombre juste après. Images intactes, menus déjà sombres avant leur ouverture. | `repeint.js`, `couleurs.js` |
| Secours | Regarde chaque élément et corrige ceux qui sont restés clairs ou illisibles. Sert aussi d'appoint au principal. | `secours.js` |
| Urgence | Négatif de la page, comme la version 1, avec les menus cachés pris en compte. | `urgence.js` |

Autour : **Images** (logos noirs, texte sur photo), **Menus** (un ton au-dessus de la page), **Cadence** (travail découpé
en tranches de 12 ms pendant le chargement, puis de 4 ms). Ces fichiers ne sont chargés que dans les pages à repeindre.

## Réglages
- Icône : Automatique, Toujours repeindre ou Ne pas toucher, choix du moteur, fond noir, sombre ou anthracite.
- « Tous mes sites » : la liste de ce que tu as réglé à la main.
- **Alt+Maj+D** : ne pas toucher au site courant, ou revenir en automatique.

## Limites connues
- Le contenu dessiné dans un canvas (Google Docs, Figma) et les images claires restent clairs.
- Un site qui impose ses couleurs en `!important` sur ses éléments passe au moteur d'urgence.
- Les pages `chrome://`, la boutique d'extensions et les fichiers locaux ne sont pas gérés.

## Autorisations
`management` : voir la liste de tes extensions. Accès aux sites : relire les feuilles de style placées sur un autre serveur.

## Tests
    node test/browser.test.mjs    # vrai Helium sans fenêtre, captures et couleurs mesurées

Sur de vrais sites : `SHOT_DIR=/dossier SHOT_URLS=https://a.fr/,https://b.fr/ node test/browser.test.mjs`

## Licence

[MIT](LICENSE).
