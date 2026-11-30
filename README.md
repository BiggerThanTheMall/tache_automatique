# Création automatique de tâches Modulr

Version 11.3.1. Lors d’un changement d’état, le script reconnaît aussi le numéro porté par l’attribut `data-estimate-id` et traite un responsable à zéro comme un champ vide. Le message de blocage indique l’étape, la raison et si la demande de création a été envoyée.

Les tests du changement d’état se lancent avec `node --test status-change.test.cjs` après installation des dépendances.

### Notes de la version 11.2.4

Version 11.2.4 : attribution au référent, puis au binôme, puis à l'utilisateur connecté uniquement lorsque les 2 rôles sont explicitement vides.

Lors d'une création (`estimate_id=0`), le formulaire ne récupère plus l'identifiant d'un ancien devis présent ailleurs sur la page. L'identifiant de la réponse doit également être nouveau par rapport au relevé avant création. Le responsable est vérifié avant l'enregistrement d'un nouveau devis, puis confirmé après la réponse.

En cas de blocage, le message indique l'étape, la raison et si une requête d'écriture a déjà été envoyée. La précédente alerte générale ne permettait pas de distinguer un responsable non confirmé, un identifiant de devis absent et une erreur serveur. Si une requête a été envoyée, vérifier le devis et ses tâches avant de réessayer.

La création, la modification via formulaire et le changement d'état utilisent le même résolveur. Les listes de collaborateurs sont lues par leur valeur sélectionnée, sans parcourir leurs options pour chercher un nom. L'ordre des collaborateurs ne détermine pas l'attribution.

Le résolveur attend une valeur stable pendant 600 ms, avec une attente maximale de 6 secondes pour les champs en chargement. Une vérification de la fiche est nécessaire avant le recours au connecté. Un rôle absent du HTML, ambigu ou en chargement n'est pas considéré comme vide : la tâche n'est pas envoyée à un autre utilisateur.

Les responsables sont lus dans le devis identifié ou dans les champs dédiés de la fiche client. Les autres devis et anciennes tâches sont exclus de la recherche. Le serveur reçoit directement l'identifiant choisi dans `task_actors_list_id`, puis le changement d'état est lancé après la réponse.

## Installation / mise à jour

[Ouvrir le script dans Tampermonkey](https://raw.githubusercontent.com/BiggerThanTheMall/tache_automatique/main/creation_tache_automatique_changement_etat_devis.user.js), accepter la mise à jour, puis recharger Modulr. Vérifier la version 11.3.1 dans Tampermonkey.

## Vérification

Avec une version récente de Node.js :

```sh
npm install
npm test
```

Les tests reproduisent Louli après Ghaïs dans une liste, le chargement différé, la priorité du référent, le recours au binôme dans un formulaire, la création d'un devis, les rôles de la fiche client, les échecs de lecture et l'identifiant réellement envoyé au serveur. Aucun test ne crée de tâche dans Modulr.

## Historique

- 30/09/2026, 11.2.4 : protection de la création avec ID 0 contre les anciens devis, rejet d'un ancien ID dans l'URL de réponse, vérification du responsable avant enregistrement et diagnostic précis du blocage. 23 tests automatisés réussis ; validation réelle dans Modulr à effectuer.
- 24/09/2026, 10 h 53 (Paris), 11.2.2 : suppression de `user_id` comme source de référent, lecture distincte du binôme et ajout de la priorité référent → binôme → connecté. Le formulaire de modification ne bénéficiait pas encore du même résolveur.
- 28/07/2026, 15 h 09, 11.2.1 : identification renforcée du client et du devis, enregistrement du devis et création de tâche par requêtes directes.
- 25/06/2026, 17 h 01, 10.4.0 : création de tâche sans second rafraîchissement et amélioration de l'exécution.

<!-- LTOA-INSTALLATION-START -->
## Liens d'installation et de mise à jour

Liens publics vérifiés sans connexion GitHub le 4 novembre 2026. Partager le lien « Installer » du script souhaité.

| Fichier | Version | Installation / `@downloadURL` | `@updateURL` |
|---|---|---|---|
| `creation_tache_automatique_changement_etat_devis.user.js` | 11.3.1 | [Installer](https://raw.githubusercontent.com/BiggerThanTheMall/tache_automatique/main/creation_tache_automatique_changement_etat_devis.user.js) | [Vérifier la version](https://raw.githubusercontent.com/BiggerThanTheMall/tache_automatique/main/creation_tache_automatique_changement_etat_devis.user.js) |

### Si le lien affiche du code au lieu d'ouvrir l'installation

Dans Tampermonkey : **Tableau de bord → Utilitaires → Importer depuis une URL**. Coller le lien « Installer » ci-dessus, lancer l'import puis confirmer l'installation ou la mise à jour. Cette méthode permet l'import même si le navigateur ne reconnaît pas automatiquement un lien `.user.js`.

### Mises à jour automatiques

Les adresses indiquées sont présentes dans l'en-tête des fichiers et restent fixes. Dans les paramètres Tampermonkey, activer les vérifications de mise à jour et choisir une fréquence régulière. Vérifier aussi que la recherche de mises à jour est autorisée pour le script concerné. Une vérification manuelle permet de tester sans attendre la prochaine vérification planifiée.

Une modification du code sur GitHub doit être accompagnée d'une augmentation de `@version` pour être reconnue comme une nouvelle version. Un commit seul ne suffit pas. Si une installation conserve une ancienne adresse, importer une fois le lien actuel dans le script existant. Ne pas supprimer le script pour conserver ses réglages.

Documentation officielle : [import depuis une URL](https://www.tampermonkey.net/faq.php?q=Q106), [version du script](https://www.tampermonkey.net/documentation.php?q=version), [adresses de mise à jour](https://www.tampermonkey.net/documentation.php?q=update_url).
<!-- LTOA-INSTALLATION-END -->
