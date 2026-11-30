# RétroMax

Application web/PWA personnelle pour gérer une collection de jeux vidéo et un atelier de restauration de consoles.

## Confidentialité

Le dépôt ne contient aucune donnée de collection. Les jeux et les fiches de l’atelier sont enregistrés uniquement dans le stockage local du navigateur (`localStorage`) de l'appareil.

Utiliser le bouton **Importer** pour charger une sauvegarde JSON privée, puis **Sauvegarde** pour exporter régulièrement une copie vers Fichiers/iCloud Drive.

## Catalogue de jeux

Ouvrir **Catalogue de jeux** dans l’onglet Collection pour consulter la date de la dernière actualisation complète, le nombre de références et le nombre de plateformes. La mise à jour ajoute les titres publics de Wikidata sur les 29 plateformes. Elle enregistre chaque plateforme traitée dans IndexedDB et reprend au dernier point enregistré après une interruption. Le catalogue de référence fourni avec l’application reste disponible hors ligne. Les ajouts déjà enregistrés restent utilisables hors ligne sur le même appareil.

Dans la fiche jeu, **Portée des suggestions** propose toutes les plateformes, le constructeur sélectionné ou la console sélectionnée. RétroMax mémorise le choix et laisse le titre libre. Le catalogue public est indépendant des sauvegardes JSON de la collection et de l’atelier.

## Atelier de restauration

L’onglet **Atelier** est séparé de la collection de jeux. Il permet d’inventorier les consoles par marque, modèle, **région** (EUR, JAP ou USA), **version matérielle** (Fat, Slim, Super Slim, Pro, OLED, révision…), statut d’acquisition (**Acquis**, **Commandé** ou **Recherché**), contenu (**Loose**, **Boîte**, **Complet** ou **Incomplet**), quantité et état (**OK**, **Semi-HS** ou **HS**), puis de noter la panne et l’intervention prévue. Les appellations régionales connues sont harmonisées automatiquement, par exemple Super Nintendo / Super Famicom, Mega Drive / Genesis et NES / Famicom. Chaque console peut aussi conserver son **prix d’achat** et un historique structuré des réparations (date, intervention et coût), avec les montants achat, réparations et total visibles directement dans la liste. Pour une fiche **Incomplet**, une checklist adaptée au modèle suit les éléments présents ou manquants : manette, alimentation externe ou câble secteur, câble vidéo, capteur/caméra, GamePad Wii U, dock Switch, Jumper/Expansion Pak N64 et VMU/carte mémoire.

Le même volet gère le stock de pièces avec la marque, la console et la **version compatibles**, la quantité disponible, l’emplacement et des notes libres. Les champs de marque, console, version et pièce proposent une autocomplétion tactile et clavier. Les modèles sont filtrés en cascade par marque, les versions proposées dépendent du modèle choisi, choisir une console peut renseigner automatiquement sa marque, et les valeurs déjà enregistrées enrichissent les propositions suivantes. La saisie libre reste possible.

Les consoles et les pièces sont regroupées par marque, recherchables et filtrables. Les consoles peuvent aussi être filtrées par statut d’acquisition et par contenu. Elles restent dans un stockage local distinct de celui des jeux, mais sont incluses ensemble dans les nouvelles sauvegardes JSON v3. Les anciennes sauvegardes de collection restent importables et ne suppriment pas un atelier existant lorsqu’elles ne contiennent aucune donnée d’atelier.

## Identité des consoles

Les couleurs et logos sont centralisés dans `PLATFORM_THEMES` (`app.js`). Chaque badge utilise un SVG local lorsque celui-ci est disponible, avec une abréviation de secours pour les autres plateformes.

Le formulaire d'ajout s'appuie sur `CONSOLE_CATALOG` : les principales consoles Sony, Nintendo, Sega et Microsoft restent proposées même lorsqu'aucun jeu de cette plateforme n'est encore présent dans la collection locale.

Les fichiers et leurs attributions sont documentés dans `assets/platforms/README.md`. Les logos servent uniquement à identifier les plateformes et restent des marques de leurs propriétaires respectifs.

## Versions

La version courante est **0.0.43**. Chaque nouvelle livraison terminée et testée incrémente le dernier nombre (`0.0.44`, `0.0.45`, etc.), met à jour le cache PWA, puis est fusionnée dans `main` et marquée par un tag Git correspondant (`v0.0.XX`).

## Guide de démarrage

Lors de la première ouverture, un guide en onze étapes explique la confidentialité de la collection, l’installation en mode app sur l’écran d’accueil de l’iPhone, la création et la configuration des fiches, le scan, les statuts, les statistiques personnalisables, l’atelier, les filtres, la multisélection et la sauvegarde JSON. Une fois fermé, il ne s’affiche plus automatiquement sur cet appareil. Le bouton **Aide** du menu inférieur permet de le revoir à tout moment.

L’installation iPhone suit le parcours Safari **Partager → Sur l’écran d’accueil → Ouvrir comme app web → Ajouter**, conformément au [guide Apple](https://support.apple.com/fr-fr/guide/iphone/iphea86e5236/ios). Les icônes 180, 192 et 512 px sont fournies localement afin que le raccourci utilise l’identité RétroMax.

## Banque locale de titres

Le champ **Titre** propose désormais des jeux issus d'une banque locale de **48 304 références titre/plateforme couvrant les 29 plateformes** du formulaire. La recherche fonctionne hors ligne après l'installation de la PWA, ne transmet pas la saisie et conserve toujours la possibilité d'entrer ou de corriger librement un titre. Choisir une proposition renseigne également le constructeur et la console correspondants.

La banque est générée depuis les données structurées CC0 de Wikidata. Sa provenance, son format et la procédure de mise à jour sont détaillés dans `assets/data/README.md`.

## Scan d’un jeu

Le bouton de scan ouvre la caméra arrière sur iPhone/iPad pour lire le code-barres d’une boîte. L’image reste sur l’appareil. Le numéro est d’abord recherché dans une petite banque locale versionnée, qui couvre notamment les éditions vérifiées de **Forza Horizon 3** sur Xbox One (`889842150032` / `0889842150032`) et **Need for Speed: The Run** sur PlayStation 3 (`5030931103650`). Les formes UPC-A et EAN-13 équivalentes désignent une seule entrée locale.

Si le numéro n’est pas connu localement, il est recherché dans le catalogue spécialisé LevelComplete. Comme ce catalogue n’autorise pas les appels directs d’une page web, le numéro passe au besoin par le relais CORS `corsproxy.io`, compatible avec GitHub Pages. Une image haute définition et la mise au point continue sont demandées lorsque l’iPhone les permet. La fiche préremplie reste entièrement modifiable avant son enregistrement. Une saisie manuelle du code et la création d’une fiche vide restent disponibles si la caméra ou la recherche ne répondent pas. Le lecteur ZXing 0.23.0 est embarqué localement afin que son chargement ne dépende pas d’un CDN. Les photos utilisées pour vérifier une édition ne sont ni copiées dans le dépôt ni envoyées par l’application.
