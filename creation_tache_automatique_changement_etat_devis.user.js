// ==UserScript==
// @name         Creation Tâche Automatique Changement Etat Devis
// @namespace    https://github.com/BiggerThanTheMall
// @version      11.3.7
// @description  Propose la tâche liée au devis avec son échéance et permet de reprendre un changement d’état sans recréer la tâche.
// @author       BiggerThanTheMall
// @match        https://courtage.modulr.fr/*
// @icon         https://courtage.modulr.fr/images/favicons/favicon-32x32.png
// @grant        none
// @updateURL    https://raw.githubusercontent.com/BiggerThanTheMall/tache_automatique/main/creation_tache_automatique_changement_etat_devis.user.js
// @downloadURL  https://raw.githubusercontent.com/BiggerThanTheMall/tache_automatique/main/creation_tache_automatique_changement_etat_devis.user.js
// ==/UserScript==

(function () {
    'use strict';

    const VERSION = '11.3.7';
    const DEBUG = false;

    const CONFIG_ETATS = {
        pending_parts: {
            titre: 'DEMANDE DE PIÈCES',
            note: 'Relancer le client pour obtenir les éléments manquants et pouvoir éditer le devis.',
            delai: 1
        },
        pricing: {
            titre: 'DEVIS À FAIRE',
            note: 'Réaliser la tarification et envoyer le devis sous 48h.',
            delai: 0
        },
        delivered: {
            titre: 'RELANCE DEVIS ENVOYÉ',
            note: 'À relancer pour validation.',
            delai: 2
        },
        pending_approval: {
            titre: 'SUIVI MISE EN PLACE',
            note: 'En attente de validation. Suivre la mise en place du contrat.',
            delai: 1
        }
    };

    const USER_ID_BY_LOGIN = {
        dkalah: '33',
        ekalah: '23',
        gkalah: '24',
        jcasimir: '28',
        lvulliod: '36',
        nkalah: '22',
        skrief: '2',
        youachbab: '39'
    };

    const USER_NAME_BY_ID = {
        '33': 'Doryan Kalah',
        '23': 'Eddy Kalah',
        '24': 'Ghais Kalah',
        '28': 'Jake Casimir',
        '36': 'Louli Vulliod',
        '22': 'Nadia Kalah',
        '2': 'Sheana Krief',
        '39': 'Youness Ouachbab'
    };

    const USER_TEXT_MAPPING = [
        { id: '33', patterns: ['dkalah', 'd. kalah'] },
        { id: '23', patterns: ['ekalah', 'eddy kalah', 'eddy'] },
        { id: '24', patterns: ['gkalah', 'ghais kalah', 'ghaïs kalah', 'ghais', 'ghaïs'] },
        { id: '28', patterns: ['jcasimir', 'j. casimir', 'casimir'] },
        { id: '36', patterns: ['lvulliod', 'louli vulliod-pin', 'louli vulliod', 'louli'] },
        { id: '22', patterns: ['nkalah', 'nadia kalah', 'nadia'] },
        { id: '2', patterns: ['skrief', 'sheana krief', 'shéana krief', 'sheana', 'shéana'] },
        { id: '39', patterns: ['youachbab', 'ouachbab'] }
    ];

    const STORAGE_PREFIX = 'modulr_auto_task_done_';
    const DONE_DURATION_MS = 24 * 60 * 60 * 1000;

    let isProcessing = false;
    let lastSubmitter = null;

    function log(...args) {
        if (!DEBUG) return;

        console.log(
            '%c[Modulr Auto Task]',
            'background:#0057b8;color:#fff;font-weight:bold;padding:2px 5px;border-radius:3px;',
            ...args
        );
    }

    function warn(...args) {
        console.warn(
            '[Modulr Auto Task]',
            ...args
        );
    }

    function error(...args) {
        console.error(
            '[Modulr Auto Task]',
            ...args
        );
    }

    function section(title) {
        if (!DEBUG) return;

        console.log('');

        console.log(
            `%c========== ${title} ==========`,
            'color:#0057b8;font-size:14px;font-weight:bold;'
        );
    }

    log(`VERSION ${VERSION} CHARGÉE`);

    function normalizeText(value) {
        return String(value || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
    }

    function normalizeUserId(value) {
        return String(value || '').trim().match(/^(?:user:)?([1-9]\d*)$/i)?.[1] || '';
    }

    function normalizeEstimateId(value) {
        const id =
            String(value || '')
                .trim();

        if (
            !id ||
            id === '0' ||
            !/^\d+$/.test(id)
        ) {
            return '';
        }

        return id;
    }

    function addValidEstimateId(
        set,
        value
    ) {
        const id =
            normalizeEstimateId(
                value
            );

        if (id) {
            set.add(id);
        }
    }

    function getParamFromUrl(
        urlValue,
        paramName
    ) {
        try {
            return new URL(
                urlValue,
                window.location.origin
            )
                .searchParams
                .get(paramName)
                ||
                '';

        } catch (_) {
            return '';
        }
    }

    function getClientIdFromUrl(
        urlValue
    ) {
        try {
            const url =
                new URL(
                    urlValue,
                    window.location.origin
                );

            return url.searchParams.get('client_id') ||
                (url.pathname.endsWith('/clients_card.php') ? url.searchParams.get('id') || '' : '');

        } catch (_) {
            return '';
        }
    }

    function getActiveUserInfo() {
        const header = [...document.querySelectorAll('.connectedUser .app_header_user_name')];
        const names = header.map(el=>exactUserId(el.textContent));
        const loginValue=String(document.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('modulr_user='));
        let login='';
        try { login=decodeURIComponent(loginValue?.slice('modulr_user='.length)||'').trim().toLowerCase(); } catch {}
        const legacy=Object.hasOwn(USER_ID_BY_LOGIN,login)?USER_ID_BY_LOGIN[login]:'';
        // L’en-tête visible prime. Toute contradiction interdit une attribution de secours.
        if(names.length && (!names.every(Boolean)||new Set(names).size!==1||(legacy&&legacy!==names[0]))){
            throw Error('Compte connecté ambigu ou non reconnu. Vérifiez le destinataire dans ModulR.');
        }
        const userId=names[0]||legacy;

        return {
            userId,

            login,

            displayName:
                USER_NAME_BY_ID[userId]
                ||
                login
                ||
                'Utilisateur inconnu',

            source:
                'utilisateur connecté — fallback final'
        };
    }

    function formatDate(
        daysToAdd
    ) {
        const d =
            new Date();

        d.setDate(
            d.getDate() +
            daysToAdd
        );

        return d.toLocaleDateString(
            'fr-FR'
        );
    }

    function getVisibleClientTaskButtonId(root = document) {
        const links = [...root.querySelectorAll('a.task_manage[id^="task:0:"][id*="entity_id:"]')]
            .filter(link => !link.closest('#related_clients,#clients_users_and_contacts,span.hidden,.client_association_sub_tab'));
        const visible = links.filter(link => link.offsetParent !== null);
        const ids = (visible.length ? visible : links).map(link =>
            link.id.match(/^task:0:(?:entity_name|class_name):Client:entity_id:([1-9]\d*)(?::|$)/i)?.[1]).filter(Boolean);
        if (new Set(ids).size > 1) throw Error('Plusieurs fiches client détectées. Création automatique suspendue.');
        return ids[0] || '';
    }

    function verifiedClient(candidates) {
        const valid = candidates.filter(([id]) => normalizeEstimateId(id));
        if (new Set(valid.map(([id])=>String(id).trim())).size > 1) throw Error('Identifiants client contradictoires. Création automatique suspendue.');
        return valid[0] || [];
    }

    function getClientIdFromFormDetailed(
        form
    ) {
        const [clientId,source] = verifiedClient([
            [form.querySelector('[name="estimate[client_id]"]')?.value, 'client du devis'],
            [form.querySelector('[name="client_id"]')?.value, 'client du formulaire'],
            [getVisibleClientTaskButtonId(document),'bouton tâche de la fiche client'],
            [getClientIdFromUrl(window.location.href),'URL de la fiche client']
        ]);
        if (clientId) return {clientId:String(clientId),source};
        return {
            clientId: '',
            source: 'introuvable'
        };
    }

    function getStatusKeyFromForm(
        form
    ) {
        return (
            form
                .querySelector(
                    '[name="estimate[status]"]'
                )
                ?.value

            ||

            form
                .querySelector(
                    '[name="estimate[status_key]"]'
                )
                ?.value

            ||

            form
                .querySelector(
                    '[name="status_key"]'
                )
                ?.value

            ||

            ''
        );
    }

    // Un sélecteur ModulR associe un select natif à des boutons radio.
    // Les options non cochées ne désignent jamais un destinataire.
    function selectedRole(root, key) {
        const ids = new Set();
        const attr = 'data-'+key+'-user-id';
        const controls = [...root.querySelectorAll('[name*="'+key+'_user_id"],['+attr+']')]
            .filter(el => !el.closest('#related_clients,.client_association_sub_tab,.task_card_people'));
        let seenEmpty = false;
        for (const el of controls) {
            if (['radio','checkbox'].includes(el.type) && !el.checked) continue;
            if (el.hasAttribute('multiple') || el.getAttribute('aria-busy')==='true' ||
                (el.tagName==='SELECT' && !el.querySelector('option'))) {
                throw Error('Sélection du responsable en cours. Attendez la fin du chargement.');
            }
            const raw = el.hasAttribute(attr) ? el.getAttribute(attr) : el.value;
            if (raw === undefined || raw === null) throw Error('Responsable du devis illisible.');
            if (!raw || raw==='0') { seenEmpty=true;continue; }
            const id = normalizeUserId(raw);
            if (!id || !Object.hasOwn(USER_NAME_BY_ID,id)) throw Error('Destinataire du devis non reconnu.');
            ids.add(id);
        }
        if (ids.size>1 || (ids.size && seenEmpty)) throw Error('Sélections de responsable contradictoires.');
        return {present:controls.length>0, userId:ids.values().next().value||'',source:'champ '+key+' du devis'};
    }

    function getReferentUserIdFromFormDetailed(form) {
        return selectedRole(form,'referent');
    }

    function ownEstimateIds(node) {
        const ids = new Set();
        if (!node?.getAttribute) return ids;
        addValidEstimateId(ids, node.getAttribute('data-estimate-id'));
        if (node.getAttribute('data-class_name') === 'EstimateData') {
            addValidEstimateId(ids, node.getAttribute('data-entity_id'));
        }
        addValidEstimateId(ids, (node.id || '').match(/^element_toggle_estimate(?:data)?_(\d+)$/i)?.[1]);
        return ids;
    }

    function getEstimateIdFromForm(form) {
        // Ne pas prendre le premier devis affiché derrière la fenêtre de création.
        const ids = new Set();
        const fields = form.querySelectorAll('[name="estimate[estimate_id]"],[name="estimate[id]"],[name="estimate_id"],[name="id_estimate"]');
        for (const field of fields) addValidEstimateId(ids, field.value);
        const choice = form.querySelector('[name="selected_subentity_id"]')?.value || '';
        addValidEstimateId(ids, choice.match(/^EstimateData:(\d+)$/i)?.[1]);
        const urls = [form.getAttribute('action'), window.location.href].filter(Boolean);
        let creation = [...fields].some(field => field.value === '0');
        for (const raw of urls) {
            const url = new URL(raw, window.location.href);
            for (const key of ['estimate_id','id_estimate']) {
                for (const value of url.searchParams.getAll(key)) {
                    if (value === '0') creation = true;
                    addValidEstimateId(ids, value);
                }
            }
        }
        if (ids.size > 1) throw Error('Numéros de devis contradictoires dans le formulaire.');
        if (creation && !ids.size) return '';
        for (let node = form; node && node !== document.body; node = node.parentElement) {
            ownEstimateIds(node).forEach(id => ids.add(id));
        }
        if (ids.size > 1) throw Error('Le numéro du formulaire diffère de la ligne du devis.');
        return ids.values().next().value || '';
    }

    function collectEstimateIdsFromRoot(
        root
    ) {
        const ids =
            new Set();

        if (
            !root ||
            !root.querySelectorAll
        ) {
            return ids;
        }

        for (const node of root.querySelectorAll('[id^="element_toggle_estimate_"],[id^="element_toggle_EstimateData_"],[data-estimate-id],[data-class_name="EstimateData"][data-entity_id]')) {
            ownEstimateIds(node).forEach(id => ids.add(id));
        }

        root
            .querySelectorAll(
                'a[href*="estimate_id="], a[href*="id_estimate="]'
            )
            .forEach(
                link => {
                    try {
                        const url =
                            new URL(
                                link.getAttribute(
                                    'href'
                                )
                                ||
                                '',

                                window.location.origin
                            );

                        addValidEstimateId(
                            ids,

                            url.searchParams
                                .get(
                                    'estimate_id'
                                )
                        );

                        addValidEstimateId(
                            ids,

                            url.searchParams
                                .get(
                                    'id_estimate'
                                )
                        );

                    } catch (_) {
                        // Ignoré.
                    }
                }
            );

        root
            .querySelectorAll(
                '[value^="EstimateData:"]'
            )
            .forEach(
                el => {
                    const match =
                        String(
                            el.value || ''
                        )
                            .match(
                                /^EstimateData:(\d+)$/i
                            );

                    if (
                        match
                    ) {
                        addValidEstimateId(
                            ids,
                            match[1]
                        );
                    }
                }
            );

        return ids;
    }

    function collectEstimateIdsFromHtml(
        html
    ) {
        const ids =
            new Set();

        if (
            !html
        ) {
            return ids;
        }

        const doc =
            new DOMParser()
                .parseFromString(
                    html,
                    'text/html'
                );

        collectEstimateIdsFromRoot(
            doc
        )
            .forEach(
                id =>
                    ids.add(
                        id
                    )
            );

        const regexes = [
            /element_toggle_estimate(?:data)?_(\d+)/gi,
            /EstimateData:(\d+)/gi,
            /[?&](?:estimate_id|id_estimate)=(\d+)/gi
        ];

        for (
            const regex
            of regexes
        ) {
            let match;

            while (
                (
                    match =
                    regex.exec(
                        html
                    )
                )
                !==
                null
            ) {
                addValidEstimateId(
                    ids,
                    match[1]
                );
            }
        }

        return ids;
    }

    function getEstimateIdFromFinalUrl(
        finalUrl
    ) {
        const openParam =
            getParamFromUrl(
                finalUrl,
                'open'
            );

        const openMatch =
            String(
                openParam || ''
            )
                .match(
                    /^element_toggle_estimate(?:data)?_(\d+)$/i
                );

        if (
            openMatch
        ) {
            const estimateId =
                normalizeEstimateId(
                    openMatch[1]
                );

            if (
                estimateId
            ) {
                log(
                    '✅ ID devis trouvé directement dans le paramètre open de l’URL finale :',
                    estimateId
                );

                return estimateId;
            }
        }

        return (
            normalizeEstimateId(
                getParamFromUrl(
                    finalUrl,
                    'estimate_id'
                )
            )

            ||

            normalizeEstimateId(
                getParamFromUrl(
                    finalUrl,
                    'id_estimate'
                )
            )

            ||

            ''
        );
    }

    function findEstimateAnchorInRoot(
        root,
        estimateId
    ) {
        if (
            !root ||
            !root.querySelector ||
            !estimateId
        ) {
            return null;
        }

        const id =
            String(
                estimateId
            );

        if (!normalizeEstimateId(id)) return null;
        const marker = root.querySelector('#element_toggle_EstimateData_' + id)
            || root.querySelector('#element_toggle_estimate_' + id)
            || root.querySelector('tr[data-class_name="EstimateData"][data-entity_id="' + id + '"]')
            || root.querySelector('[data-estimate-id="' + id + '"]')
            || root.querySelector('[value="EstimateData:' + id + '"]');
        if (marker) return marker;

        for (const link of root.querySelectorAll('a[href*="estimate_id="], a[href*="id_estimate="]')) {
            if (getParamFromUrl(link.href, 'estimate_id') === id || getParamFromUrl(link.href, 'id_estimate') === id) {
                return link;
            }
        }

        return null;
    }

    function estimateIdsInContainer(node) {
        const ids = collectEstimateIdsFromRoot(node);
        ownEstimateIds(node).forEach(id => ids.add(id));
        return ids;
    }

    function findEstimateContainerInRoot(root, estimateId) {
        const anchor = findEstimateAnchorInRoot(root, estimateId);
        if (!anchor) return null;
        if (anchor.matches('tr[data-class_name="EstimateData"],[id^="element_toggle_EstimateData_"]')) {
            if ([...estimateIdsInContainer(anchor)].some(id => id !== String(estimateId))) return null;
            return anchor;
        }

        const fallback = anchor.closest(
            'tr, li, .card, .panel, .box, .well, [data-estimate-id], [class*="estimate"], [id*="estimate"], [class*="devis"], [id*="devis"]'
        ) || anchor.parentElement || anchor;
        const roleField = '[name*="referent_user_id"], [name*="binome_user_id"], [data-referent-user-id], [data-binome-user-id]';
        for (let node = anchor; node && node !== root.body; node = node.parentElement) {
            const text = normalizeText(node.textContent);
            if (node.querySelector(roleField) || text.includes('referent') || text.includes('binome')) {
                const ids = estimateIdsInContainer(node);
                if ([...ids].some(id => id !== estimateId)) break;
                return node;
            }
        }
        return [...estimateIdsInContainer(fallback)].some(id => id !== estimateId) ? anchor : fallback;
    }

    function exactUserId(value) {
        const key = normalizeText(value);
        if (!key) return '';
        const ids = new Set();
        for (const [id,name] of Object.entries(USER_NAME_BY_ID)) {
            if (normalizeText(name) === key) ids.add(id);
        }
        if (Object.hasOwn(USER_ID_BY_LOGIN,key)) ids.add(USER_ID_BY_LOGIN[key]);
        for (const user of USER_TEXT_MAPPING) {
            if (user.patterns.some(p => p.includes(' ') && normalizeText(p) === key)) ids.add(user.id);
        }
        return ids.size === 1 ? ids.values().next().value : '';
    }

    function extractUserIdNearRoleDetailed(root, rolePatterns, sourceLabel) {
        if (!root) return { userId: '', source: 'conteneur absent' };
        const roles = rolePatterns.map(normalizeText);
        const ids = new Set();
        let unknown = false;
        for (const label of root.querySelectorAll('p,dt,label,th,td,span,strong,b,div')) {
            const text = normalizeText(label.textContent).replace(/\s*:\s*$/, '');
            if (!roles.some(r => text === r || text === r+' du devis' || text === r+' commercial')) continue;
            const value = label.nextElementSibling;
            if (!value || !root.contains(value)) continue;
            if (label.tagName==='P' && value.tagName!=='P') continue;
            const name = normalizeText(value.textContent);
            if (!name || ['aucun','non renseigné','non renseigne','-'].includes(name)) continue;
            const id = exactUserId(name);
            if (id) ids.add(id);
            else unknown = true;
        }
        if (unknown || ids.size > 1) throw Error(sourceLabel+' ambigu ou non reconnu. Vérifiez le destinataire dans ModulR.');
        return { userId: ids.values().next().value || '', source: sourceLabel+' du devis sélectionné' };
    }

    function extractUserIdFromElementDetailed(root) {
        if (!root) return {userId:'',source:'conteneur absent'};
        const role=selectedRole(root,'referent');
        return role.present ? role : extractUserIdNearRoleDetailed(root,['référent','referent'],'référent');
    }

    function extractBinomeUserIdFromElementDetailed(root) {
        if (!root) return {userId:'',source:'conteneur absent'};
        const role=selectedRole(root,'binome');
        return role.present ? role : extractUserIdNearRoleDetailed(root,['binôme','binome'],'binôme');
    }

    function getReferentUserIdFromEstimateRootDetailed(
        root,
        estimateId
    ) {
        const container =
            findEstimateContainerInRoot(
                root,
                estimateId
            );

        const result =
            extractUserIdFromElementDetailed(
                container
            );

        return {
            ...result,

            containerFound:
                Boolean(
                    container
                )
        };
    }

    function getBinomeUserIdFromEstimateRootDetailed(
        root,
        estimateId
    ) {
        const container =
            findEstimateContainerInRoot(
                root,
                estimateId
            );

        const result =
            extractBinomeUserIdFromElementDetailed(
                container
            );

        return {
            ...result,

            containerFound:
                Boolean(
                    container
                )
        };
    }

    async function fetchFreshPage(
        urlValue
    ) {
        const response =
            await fetch(
                urlValue ||
                window.location.href,

                {
                    method: 'GET',
                    cache: 'no-store',
                    credentials: 'same-origin',
                    redirect: 'follow'
                }
            );

        if (
            !response.ok
        ) {
            throw new Error(
                `Impossible de recharger la fiche client : HTTP ${response.status}`
            );
        }

        const html =
            await response.text();

        return {
            html,

            doc:
                new DOMParser()
                    .parseFromString(
                        html,
                        'text/html'
                    ),

            finalUrl:
                response.url
                ||
                urlValue
                ||
                window.location.href
        };
    }

    function getFormDataWithSubmitter(
        form,
        submitter
    ) {
        const formData =
            new FormData(
                form
            );

        if (
            submitter &&
            submitter.name &&
            !submitter.disabled &&
            !formData.has(
                submitter.name
            )
        ) {
            formData.append(
                submitter.name,
                submitter.value || ''
            );
        }

        return formData;
    }

    function makeTaskSignature(
        data,
        estimateId
    ) {
        return [
            data.statusKey || '',
            data.clientId || '',
            estimateId || '',
            data.userId || '',
            new Date()
                .toISOString()
                .slice(
                    0,
                    10
                )
        ].join('|');
    }

    function cleanOldDoneKeys() {
        for (const key of Object.keys(sessionStorage)) {
            if (!key.startsWith(STORAGE_PREFIX)) continue;
            const timestamp=Number(String(sessionStorage.getItem(key)||'').replace(/^pending:/,''));
            if (!timestamp || Date.now()-timestamp>DONE_DURATION_MS) sessionStorage.removeItem(key);
        }
    }

    function taskRows(doc) {
        return [...doc.querySelectorAll('tr[id^="task:"]')].filter(row =>
            /^task:[1-9]\d*$/.test(row.id) && !row.closest('#related_clients,.client_association_sub_tab'));
    }

    function taskMatches(row, title, userId, estimateId) {
        const name = row.querySelector('.task_list_name');
        if (!name || normalizeText(name.textContent)!==normalizeText(title)) return false;
        const table = row.closest('table');
        const head = [...(table?.querySelectorAll('tr') || [])].find(tr =>
            tr.closest('table')===table && [...tr.children].some(el => el.tagName==='TH' && normalizeText(el.textContent)==='assignee a'));
        if (!head || head.children.length!==row.children.length) return false;
        const index = [...head.children].findIndex(c=>normalizeText(c.textContent)==='assignee a');
        if (index<0 || exactUserId(row.children[index].textContent)!==String(userId)) return false;
        const refs = new Set();
        for (const a of row.querySelectorAll('a[href*="estimate_id="]')) {
            // Le panneau Tâches est replié dans la réponse HTML de la fiche.
            // Seuls les liens masqués dans la ligne elle-même sont exclus.
            const hidden = a.closest('.hidden,[hidden]');
            if (hidden && (row.contains(hidden) || !hidden.matches('#card_tasks_container.tab_content'))) continue;
            const url = new URL(a.getAttribute('href'),location.origin);
            if (url.origin!==location.origin || !url.pathname.endsWith('/EstimatesCard.php')) continue;
            url.searchParams.getAll('estimate_id').forEach(id=>refs.add(id));
        }
        return refs.size===1 && refs.has(String(estimateId));
    }

    async function readTaskState(clientId, estimateId) {
        const url = new URL('/fr/scripts/clients/clients_card.php',location.origin);
        url.searchParams.set('id',clientId);
        const page = await fetchFreshPage(url.href);
        if (new URL(page.finalUrl).origin!==location.origin || getClientIdFromUrl(page.finalUrl)!==String(clientId))
            throw Error('La fiche demandée n’a pas pu être confirmée.');
        const rows = page.doc.querySelectorAll('tr[data-class_name="EstimateData"][data-entity_id="'+estimateId+'"]');
        if (rows.length!==1) throw Error('Le devis ne figure pas une seule fois sur la fiche. Vérifiez le rattachement.');
        return taskRows(page.doc);
    }

    function sameSubject(rows, title, id) {
        return rows.filter(row => normalizeText(row.querySelector('.task_list_name')?.textContent) === normalizeText(title)
            && [...row.querySelectorAll('a[href*="estimate_id="]')].some(a =>
                new URL(a.getAttribute('href'),location.origin).searchParams.getAll('estimate_id').includes(String(id))));
    }

    function openTaskInfo(row) {
        const table=row.closest('table');
        const header=[...(table?.querySelectorAll('tr')||[])].find(tr =>
            tr.closest('table')===table && [...tr.children].some(el=>el.tagName==='TH' && normalizeText(el.textContent)==='etat'));
        if(!header || header.children.length!==row.children.length) return null;
        const value = label => row.children[[...header.children].findIndex(c=>normalizeText(c.textContent)===label)]?.textContent.trim().replace(/\s+/g,' ');
        const due=value('date prevue');
        if(!due || normalizeText(value('etat'))!=='a faire')return null;
        return {id:row.id.slice(5), due};
    }

    function suggestedHour(days, now=new Date()) {
        const minutes = days ? 1020 : Math.min(1439,Math.max(1020,now.getHours()*60+now.getMinutes()+30));
        return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
    }

    function checkDue(due, days, hour) {
        const now=new Date();
        if (due!==formatDate(days) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hour) ||
            (!days && hour<=now.toTimeString().slice(0,5))) {
            throw Error('Vérifiez la date et choisissez une heure à venir.');
        }
    }

    // Demander une confirmation avant toute création de tâche.
    function reviewTask(data, id, config, due, existing=null) {
        return new Promise(resolve => {
            if (document.getElementById('ltoa-task-review')) return resolve(false);
            const dialog = document.createElement('dialog');
            dialog.id = 'ltoa-task-review';
            dialog.setAttribute('aria-labelledby','ltoa-task-review-title');
            dialog.style.cssText='padding:22px;border:1px solid var(--mdr-color-border,#d2dae0);border-radius:var(--mdr-radius-lg,12px);max-width:min(440px,92vw);box-sizing:border-box;font:inherit;color:var(--mdr-color-text,#131f2e);background:var(--mdr-color-surface,#fff);box-shadow:0 12px 40px #131f2e30';
            const title = document.createElement('h2');
            title.id='ltoa-task-review-title';title.textContent='Vérifier la tâche proposée';
            title.style.cssText='margin:0 0 12px;font-size:18px';
            const info = document.createElement('p');
            info.textContent='Fiche n° '+data.clientId+' · Devis n° '+id;
            const subject=document.createElement('strong');subject.textContent=config.titre;
            const detail=document.createElement('p');
            detail.textContent=USER_NAME_BY_ID[data.userId]+' · '+due;
            const memo=document.createElement('p');memo.textContent=config.note;
            if (data.nextState) info.textContent+=' · '+data.nextState;
            const label=document.createElement('label');
            const time=document.createElement('input');
            if (existing) {
                title.textContent='Tâche n° '+existing.id+' déjà liée au devis';
                detail.textContent=USER_NAME_BY_ID[data.userId]+' · '+existing.due+' · À faire';
                memo.textContent='Seul l’état du devis sera modifié. La tâche existante sera conservée.';
            } else {
                label.textContent='Heure prévue ';
                time.type='time';time.required=true;time.value=suggestedHour(config.delai);
                time.style.cssText='font:inherit;padding:5px 8px;border:1px solid var(--mdr-color-border,#d2dae0);border-radius:6px';
                label.append(time);
            }
            const buttons=document.createElement('div');buttons.style.cssText='display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:18px';
            const stop=document.createElement('button'), send=document.createElement('button');
            stop.type=send.type='button';stop.className=send.className='ui_button';
            stop.textContent='Annuler';stop.autofocus=true;send.textContent=existing?'Changer uniquement l’état':'Créer la tâche';
            send.style.cssText='color:#fff;background:var(--mdr-color-primary,#516f83)';
            let done=false;
            const settle=accepted=>{
                if(done)return;
                done=true;dialog.remove();
                resolve(accepted);
            };
            stop.onclick=()=>settle(false);
            send.onclick=()=>{
                if(!existing) {
                    try { checkDue(due,config.delai,time.value); }
                    catch (e) { time.setCustomValidity(e.message);time.reportValidity();return; }
                }
                settle(existing ? true : time.value);
            };
            time.oninput=()=>time.setCustomValidity('');
            dialog.addEventListener('cancel',e=>{e.preventDefault();settle(false)});
            dialog.addEventListener('close',()=>settle(false));
            buttons.append(stop,send);dialog.append(title,info,subject,detail);
            if(!existing)dialog.append(label);
            dialog.append(memo,buttons);
            if(typeof dialog.showModal!=='function')return resolve(false);
            document.body.append(dialog);dialog.showModal();
        });
    }

    async function createTask(data, estimateId, onRequestSent) {
        const config =
            CONFIG_ETATS[
                data.statusKey
            ];

        if (
            !config
        ) {
            throw new Error(
                `État non configuré : ${data.statusKey}`
            );
        }

        const cleanEstimateId =
            normalizeEstimateId(
                estimateId
            );

        if (
            !/^[1-9]\d*$/.test(data.clientId) ||
            !/^[1-9]\d*$/.test(data.userId) ||
            !Object.hasOwn(USER_NAME_BY_ID,data.userId) ||
            !cleanEstimateId
        ) {
            throw new Error(
                `Données insuffisantes : client=${data.clientId || 'vide'}, `
                +
                `devis=${cleanEstimateId || 'vide'}, utilisateur=${data.userId || 'vide'}`
            );
        }

        const signature =
            makeTaskSignature(
                data,
                cleanEstimateId
            );

        const storageKey =
            STORAGE_PREFIX
            +
            signature;

        const saved = sessionStorage.getItem(storageKey);
        if (!data.statusOnlyAllowed && saved?.startsWith('pending:')) {
            throw Error('Un envoi précédent reste à vérifier dans les tâches du devis. Aucun nouvel envoi.');
        }
        if (!data.statusOnlyAllowed && saved) return {alreadyDone:true, signature};
        if (/fallback/i.test(data.referentSource||'') &&
            !confirm('Référent non identifié sur le devis n° '+cleanEstimateId+'. Attribuer la tâche à '+USER_NAME_BY_ID[data.userId]+' ?')) {
            throw Error('Affectation annulée.');
        }
        const before = await readTaskState(data.clientId,cleanEstimateId);
        const matching = row => taskMatches(row, config.titre, data.userId, cleanEstimateId);
        if (location.pathname.endsWith('/clients_card.php') && taskRows(document).length && !before.length) {
            throw Error('Les tâches existantes sont absentes de la relecture. Création suspendue.');
        }
        const activeClient = getClientIdFromUrl(window.location.href);
        if (activeClient && activeClient !== String(data.clientId)) throw Error('La fiche active a changé.');
        const relevant = rows=>sameSubject(rows,config.titre,cleanEstimateId);
        const candidates=relevant(before);
        const local=relevant(taskRows(document));
        const first=window.location.href;
        if(candidates.length || local.length) {
            // Si le POST a réussi mais que la navigation s'est arrêtée, ne jamais reposter.
            const info=candidates.length===1 && matching(candidates[0]) && openTaskInfo(candidates[0]);
            if (!data.statusOnlyAllowed || !info || !activeClient || local.length!==1 ||
                local[0].id!==candidates[0].id || !matching(local[0]) || !openTaskInfo(local[0])) {
                throw Error('Une tâche de même titre est déjà liée à ce devis. Vérifiez la ligne avant de continuer.');
            }
            if (!await reviewTask(data,cleanEstimateId,config,'',info)) {
                throw Error('Aucune tâche créée. Reprise annulée.');
            }
            const check=relevant(await readTaskState(data.clientId,cleanEstimateId));
            if (first!==window.location.href || check.length!==1 || check[0].id!==candidates[0].id ||
                !matching(check[0]) || openTaskInfo(check[0])?.due!==info.due) {
                throw Error('La tâche existante ou la fiche a changé. Aucun changement d’état effectué.');
            }
            return {alreadyDone:true, signature, existingTaskId:info.id};
        }
        if (saved) throw Error('Un envoi précédent reste à vérifier dans les tâches du devis. Aucun nouvel envoi.');
        const known = new Set(before.map(row=>row.id));

        const body =
            new URLSearchParams();

        body.append(
            'action',
            'send'
        );

        body.append(
            'mode',
            'create'
        );

        body.append(
            'entity_id',
            data.clientId
        );

        body.append(
            'class_name',
            'Client'
        );

        body.append(
            'task_mode',
            'from_scratch'
        );

        body.append(
            'task[name]',
            config.titre
        );

        body.append(
            'task[recall_date]',
            formatDate(
                config.delai
            )
        );

        // Le choix individuel et la liste d'acteurs ont désormais des champs distincts.
        body.append('task_user_id',String(data.userId));
        body.append('task_actors_list_id','');

        body.append(
            'task[event_type]',
            '195'
        );

        body.append(
            'task[notes]',
            config.note
        );

        body.append(
            'task_related_to_entity',
            'EstimateData'
        );

        body.append(
            'selected_subentity_id',
            `EstimateData:${cleanEstimateId}`
        );

        section(
            'CRÉATION DE LA TÂCHE'
        );

        if (DEBUG) console.table({
            titre:
                config.titre,

            statusKey:
                data.statusKey,

            clientId:
                data.clientId,

            clientSource:
                data.clientSource
                ||
                '(non précisée)',

            estimateId:
                cleanEstimateId,

            estimateIdSource:
                data.estimateIdSource
                ||
                '(non précisée)',

            userId:
                data.userId,

            referentSource:
                data.referentSource
                ||
                '(non précisée)',

            taskActor:
                `user:${data.userId}`
        });

        const openedAt=window.location.href;
        const hour=await reviewTask(data,cleanEstimateId,config,body.get('task[recall_date]'));
        if (!hour) {
            throw Error('Aucune tâche créée. Vérifiez le devis avant de poursuivre.');
        }
        if (window.location.href!==openedAt || body.get('task[recall_date]')!==formatDate(config.delai)) {
            throw Error('La page ou la date a changé depuis la préparation.');
        }
        // Une autre fenêtre peut avoir créé la tâche pendant que la boîte était ouverte.
        const current=await readTaskState(data.clientId,cleanEstimateId);
        if(openedAt!==window.location.href || relevant(current).length ||
            before.some(row=>!current.some(c=>c.id===row.id))) {
            throw Error('Les tâches ou la fiche ont changé. Vérifiez avant de poursuivre.');
        }
        checkDue(body.get('task[recall_date]'),config.delai,hour);
        body.append('task[recall_hour]',hour);
        if (sessionStorage.getItem(storageKey)) throw Error('Cette demande est déjà en cours.');
        sessionStorage.setItem(storageKey,'pending:'+Date.now());
        onRequestSent?.();
        const response =
            await fetch(
                'https://courtage.modulr.fr/fr/scripts/Tasks/TasksManage.php',

                {
                    method:
                        'POST',

                    credentials:
                        'same-origin',

                    headers: {
                        'Content-Type':
                            'application/x-www-form-urlencoded; charset=UTF-8',

                        'X-Requested-With':
                            'XMLHttpRequest'
                    },

                    body:
                        body.toString()
                }
            );

        if (
            !response.ok
        ) {
            throw new Error(
                `Erreur serveur création tâche : HTTP ${response.status}`
            );
        }

        // Une réponse HTTP 200 peut aussi être le formulaire avec une erreur.
        const after = await readTaskState(data.clientId,cleanEstimateId);
        const created = after.filter(row=>!known.has(row.id) && matching(row));
        if (created.length!==1 || relevant(after).length!==1) throw Error('Création non confirmée. Vérifiez le destinataire et le devis dans la liste des tâches.');
        sessionStorage
            .setItem(
                storageKey,
                String(
                    Date.now()
                )
            );

        log(
            '✅ Tâche créée avec succès :',
            {
                titre:
                    config.titre,

                clientId:
                    data.clientId,

                estimateId:
                    cleanEstimateId,

                userId:
                    data.userId,

                referentSource:
                    data.referentSource
                    ||
                    ''
            }
        );

        return {
            alreadyDone:
                false,

            signature
        };
    }

    async function runNativeFormSubmitByFetch(
        form,
        submitter
    ) {
        const method =
            (
                form.method
                ||
                'POST'
            )
                .toUpperCase();

        const actionUrl =
            new URL(
                form.getAttribute(
                    'action'
                )
                ||
                window.location.href,

                window.location.href
            );

        if (actionUrl.origin !== location.origin || !actionUrl.pathname.endsWith('/estimates_manage.php')) {
            throw Error('Destination du formulaire de devis non reconnue.');
        }
        const formData =
            getFormDataWithSubmitter(
                form,
                submitter
            );

        let response;

        if (
            method === 'GET'
        ) {
            const params =
                new URLSearchParams();

            for (
                const [
                    key,
                    value
                ]
                of formData.entries()
            ) {
                if (
                    !(
                        value
                        instanceof File
                    )
                ) {
                    params.append(
                        key,
                        String(
                            value
                        )
                    );
                }
            }

            actionUrl.search =
                params.toString();

            response =
                await fetch(
                    actionUrl.href,

                    {
                        method:
                            'GET',

                        credentials:
                            'same-origin',

                        redirect:
                            'follow'
                    }
                );

        } else {
            response =
                await fetch(
                    actionUrl.href,

                    {
                        method:
                            'POST',

                        credentials:
                            'same-origin',

                        redirect:
                            'follow',

                        body:
                            formData
                    }
                );
        }

        if (
            !response.ok
        ) {
            throw new Error(
                `Erreur Modulr enregistrement devis : HTTP ${response.status}`
            );
        }

        const html =
            await response.text();

        return {
            html,

            finalUrl:
                response.url
                ||
                window.location.href,

            formData
        };
    }

    function submitFormNatively(
        form,
        submitter
    ) {
        if (
            submitter &&
            submitter.name
        ) {
            const hidden =
                document.createElement(
                    'input'
                );

            hidden.type =
                'hidden';

            hidden.name =
                submitter.name;

            hidden.value =
                submitter.value
                ||
                '';

            hidden.setAttribute(
                'data-modulr-auto-task-submit',
                '1'
            );

            form.appendChild(
                hidden
            );
        }

        HTMLFormElement
            .prototype
            .submit
            .call(
                form
            );
    }

    async function resolveNewEstimateContext({
        idsBefore,
        nativeResult,
        referentFromForm
    }) {
        section(
            'IDENTIFICATION DU NOUVEAU DEVIS'
        );

        const finalUrlEstimateId =
            getEstimateIdFromFinalUrl(
                nativeResult.finalUrl
            );

        const idsAfterResponse =
            collectEstimateIdsFromHtml(
                nativeResult.html
                ||
                ''
            );

        const newIds =
            Array
                .from(
                    idsAfterResponse
                )
                .filter(
                    id =>
                        !idsBefore.has(
                            id
                        )
                );

        if (DEBUG) console.table({
            finalUrl:
                nativeResult.finalUrl,

            finalUrlEstimateId:
                finalUrlEstimateId
                ||
                '(aucun)',

            idsAvant:
                Array
                    .from(
                        idsBefore
                    )
                    .join(
                        ', '
                    )
                ||
                '(aucun)',

            idsApresReponse:
                Array
                    .from(
                        idsAfterResponse
                    )
                    .join(
                        ', '
                    )
                ||
                '(aucun)',

            nouveauxIds:
                newIds.join(
                    ', '
                )
                ||
                '(aucun)'
        });

        if (finalUrlEstimateId && idsBefore.has(finalUrlEstimateId)) throw Error('La réponse cible un devis déjà affiché.');
        if (finalUrlEstimateId && idsAfterResponse.size && !idsAfterResponse.has(finalUrlEstimateId)) {
            throw Error('Le devis de retour ne figure pas sur la fiche reçue.');
        }
        let estimateId =
            finalUrlEstimateId;

        let estimateIdSource =
            estimateId
                ? 'paramètre open / ID explicite dans URL finale Modulr'
                : '';

        if (
            !estimateId &&
            idsBefore.size > 0 && newIds.length === 1
        ) {
            estimateId =
                newIds[0];

            estimateIdSource =
                'différence exacte IDs après - avant dans la réponse HTML';
        }

        if (
            !estimateId
        ) {
            throw new Error(
                'Impossible d’identifier de façon fiable le nouvel ID du devis.'
            );
        }

        log(
            `✅ Nouveau devis identifié : ${estimateId} (${estimateIdSource})`
        );

        let referent =
            referentFromForm;

        if (
            referent.userId
        ) {
            log(
                `✅ Référent déjà trouvé dans le formulaire : user:${referent.userId} (${referent.source})`
            );

        } else {
            const responseDoc =
                new DOMParser()
                    .parseFromString(
                        nativeResult.html
                        ||
                        '',

                        'text/html'
                    );

            referent =
                getReferentUserIdFromEstimateRootDetailed(
                    responseDoc,
                    estimateId
                );
        }

        if (
            !referent.userId
        ) {
            warn(
                '⚠️ Référent absent de la réponse. Vérification ciblée de la fiche client.'
            );

            const freshPage =
                await fetchFreshPage(
                    nativeResult.finalUrl
                );

            referent =
                getReferentUserIdFromEstimateRootDetailed(
                    freshPage.doc,
                    estimateId
                );
        }

        if (
            !referent.userId
        ) {
            const responseDoc =
                new DOMParser()
                    .parseFromString(
                        nativeResult.html
                        ||
                        '',

                        'text/html'
                    );

            let binome =
                getBinomeUserIdFromEstimateRootDetailed(
                    responseDoc,
                    estimateId
                );

            if (
                !binome.userId
            ) {
                try {
                    const freshPage =
                        await fetchFreshPage(
                            nativeResult.finalUrl
                        );

                    binome =
                        getBinomeUserIdFromEstimateRootDetailed(
                            freshPage.doc,
                            estimateId
                        );

                } catch (
                    err
                ) {
                    warn(
                        '⚠️ Vérification ciblée du binôme impossible :',
                        err
                    );
                }
            }

            if (
                binome.userId
            ) {
                referent = {
                    userId:
                        binome.userId,

                    source:
                        `fallback binôme → ${binome.source}`
                };

                log(
                    `✅ Référent introuvable. Fallback binôme : user:${binome.userId} (${binome.source})`
                );

            } else {
                const activeUser =
                    getActiveUserInfo();

                if (
                    !activeUser.userId
                ) {
                    throw new Error(
                        'Référent et binôme introuvables et utilisateur connecté non identifiable.'
                    );
                }

                referent =
                    activeUser;

                warn(
                    `⚠️ Référent et binôme introuvables. Fallback final vers l’utilisateur connecté : ${activeUser.displayName} (user:${activeUser.userId}).`
                );
            }
        }

        return {
            estimateId,

            estimateIdSource,

            userId:
                referent.userId,

            referentSource:
                referent.source
        };
    }

    function getEstimateIdFromStatusLinkDetailed(link) {
        const url = new URL(link.href, window.location.href);
        if (url.origin !== window.location.origin) return { estimateId:'', source:'origine inconnue' };
        const ids = new Set();
        for (const key of ['estimate_id', 'id_estimate']) {
            for (const value of url.searchParams.getAll(key)) {
                if (!normalizeEstimateId(value)) return { estimateId:'', source:'numéro de devis absent' };
                ids.add(value);
            }
        }
        for (const value of url.searchParams.getAll('open')) {
            addValidEstimateId(ids, value.match(/^element_toggle_estimate(?:data)?_(\d+)$/i)?.[1]);
        }
        for (let node = link; node && node !== document.body; node = node.parentElement) {
            ownEstimateIds(node).forEach(id => ids.add(id));
        }
        if (ids.size > 1) return { estimateId:'', source:'numéros de devis contradictoires' };
        if (ids.size === 1) return { estimateId:ids.values().next().value, source:'lien et ligne du devis' };
        // Le paramètre open de la fiche peut toujours désigner un autre devis.
        return { estimateId:'', source:'aucun devis identifié sur cette ligne' };
    }

    async function resolveExistingEstimateReferent(
        link,
        estimateId
    ) {
        section(
            'RECHERCHE DE L’ASSIGNÉ DU DEVIS EXISTANT'
        );

        const url =
            new URL(
                link.href,
                window.location.origin
            );

        const urlCandidates = [
            {
                source:
                    'URL / referent_user_id',

                value:
                    url.searchParams
                        .get(
                            'referent_user_id'
                        )
            },

            {
                source:
                    'URL / referent_id',

                value:
                    url.searchParams
                        .get(
                            'referent_id'
                        )
            }
        ];

        const urlIds = new Set(urlCandidates.map(entry=>normalizeUserId(entry.value)).filter(Boolean));
        const directReferent = getReferentUserIdFromEstimateRootDetailed(document,estimateId);
        if (directReferent.userId) urlIds.add(directReferent.userId);
        if (urlIds.size>1) throw Error('Référents différents sur la ligne et dans le lien du devis.');
        if (urlIds.size===1 && !directReferent.userId) return {userId:urlIds.values().next().value,source:'lien du devis'};

        if (
            directReferent.userId
        ) {
            log(
                `✅ Référent trouvé dans le devis ${estimateId} : user:${directReferent.userId} (${directReferent.source})`
            );

            return directReferent;
        }

        warn(
            `⚠️ Référent non trouvé immédiatement pour le devis ${estimateId}. Vérification ciblée de la fiche client.`
        );

        const freshPage = await fetchFreshPage(window.location.href);
        const freshReferent = getReferentUserIdFromEstimateRootDetailed(freshPage.doc, estimateId);
        if (freshReferent.userId) return freshReferent;

        const directBinome =
            getBinomeUserIdFromEstimateRootDetailed(
                document,
                estimateId
            );

        if (
            directBinome.userId
        ) {
            log(
                `✅ Aucun référent trouvé. Fallback binôme : user:${directBinome.userId} (${directBinome.source})`
            );

            return {
                userId:
                    directBinome.userId,

                source:
                    `fallback binôme → ${directBinome.source}`
            };
        }

        if (
            freshPage
        ) {
            const freshBinome =
                getBinomeUserIdFromEstimateRootDetailed(
                    freshPage.doc,
                    estimateId
                );

            if (
                freshBinome.userId
            ) {
                log(
                    `✅ Aucun référent trouvé. Fallback binôme après vérification ciblée : user:${freshBinome.userId} (${freshBinome.source})`
                );

                return {
                    userId:
                        freshBinome.userId,

                    source:
                        `fallback binôme après vérification ciblée → ${freshBinome.source}`
                };
            }
        }

        const activeUser =
            getActiveUserInfo();

        if (
            !activeUser.userId
        ) {
            throw new Error(
                `Référent et binôme du devis ${estimateId} introuvables et utilisateur connecté non identifiable.`
            );
        }

        warn(
            `⚠️ Référent et binôme réellement introuvables. Fallback final vers ${activeUser.displayName} (user:${activeUser.userId}).`
        );

        return activeUser;
    }

    async function handleEstimateStatusUpdate(
        link,
        event
    ) {
        if (
            event.defaultPrevented
        ) {
            return;
        }

        if (
            event.button !== undefined &&
            event.button !== 0
        ) {
            return;
        }

        if (
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.altKey
        ) {
            return;
        }

        const url =
            new URL(
                link.href,
                window.location.origin
            );

        const statusKey =
            url.searchParams
                .get(
                    'status_key'
                );

        if (
            !CONFIG_ETATS[
                statusKey
            ]
        ) {
            return;
        }

        event.preventDefault();

        event
            .stopImmediatePropagation();

        if (
            isProcessing
        ) {
            return;
        }

        isProcessing =
            true;

        section(
            'CHANGEMENT D’ÉTAT D’UN DEVIS EXISTANT'
        );

        let stage = 'Identification du devis';
        let taskRequestSent = false;
        let taskConfirmed = false;
        try {
            const estimateInfo =
                getEstimateIdFromStatusLinkDetailed(
                    link
                );

            if (
                !estimateInfo.estimateId
            ) {
                throw new Error(
                    `Impossible d’identifier le devis concerné (${estimateInfo.source}).`
                );
            }

            const estimateId =
                estimateInfo.estimateId;

            stage = 'Identification du client';
            const estimateContainer =
                findEstimateContainerInRoot(
                    document,
                    estimateId
                );

            const clientField = estimateContainer?.querySelector('[name="estimate[client_id]"], [name="client_id"]');
            const candidates = [
                [url.searchParams.get('client_id'), 'URL du changement d’état'],
                [url.searchParams.get('class_name') === 'Client' ? url.searchParams.get('entity_id') : '', 'URL du changement d’état'],
                [clientField?.value, 'conteneur du devis'],
                [getParamFromUrl(window.location.href, 'client_id'), 'URL de la fiche client'],
                [getVisibleClientTaskButtonId(document), 'bouton tâche de la fiche client'],
                [getClientIdFromUrl(window.location.href), 'URL de la fiche client']
            ];
            const [clientId, clientSource] = verifiedClient(candidates);

            if (
                !clientId
            ) {
                throw new Error(
                    `Impossible d’identifier le client du devis ${estimateId}.`
                );
            }

            log(
                `✅ Client identifié : ${clientId} (${clientSource})`
            );

            stage = 'Identification du responsable';
            const referent =
                await resolveExistingEstimateReferent(
                    link,
                    estimateId
                );

            if (
                !referent.userId
            ) {
                throw new Error(
                    `Impossible d’identifier un utilisateur pour le devis ${estimateId}.`
                );
            }

            section(
                'CONTEXTE FINAL DU CHANGEMENT D’ÉTAT'
            );

            if (DEBUG) console.table({
                statusKey,

                clientId,

                clientSource,

                estimateId,

                estimateIdSource:
                    estimateInfo.source,

                userId:
                    referent.userId,

                referentSource:
                    referent.source,

                nouvelleTache:
                    CONFIG_ETATS[
                        statusKey
                    ].titre
            });

            stage = 'Création de la tâche';
            const taskOutcome = await createTask(
                {
                    statusOnlyAllowed:true,
                    nextState:link.textContent.trim().slice(0,60),
                    statusKey,

                    clientId,

                    clientSource,

                    userId:
                        referent.userId,

                    referentSource:
                        referent.source,

                    estimateIdSource:
                        estimateInfo.source
                },

                estimateId,
                () => { taskRequestSent = true; }
            );
            taskConfirmed = true;
            stage = 'Ouverture du nouvel état';
            if(new URL(link.href,window.location.origin).href!==url.href) throw Error('La destination a changé. Vérifiez le devis.');
            if(taskOutcome.existingTaskId) log('Reprise avec la tâche existante', taskOutcome.existingTaskId);

            log(
                `✅ Tâche créée. Lancement maintenant du changement d’état du devis ${estimateId}.`
            );

            window.location.href = url.href;

        } catch (
            err
        ) {
            if (!taskRequestSent && err.message.startsWith('Aucune tâche créée.')) return;
            error(
                'Erreur changement d’état du devis :',
                err
            );

            isProcessing =
                false;

            let advice = 'Aucune demande de création de tâche envoyée.';
            if (taskConfirmed) advice = 'La tâche a déjà été enregistrée. Vérifiez le devis avant de reprendre.';
            else if (taskRequestSent) advice = 'La demande a été envoyée. Vérifiez les tâches du devis avant de réessayer pour éviter un doublon.';
            alert(`Changement d’état interrompu.\n\n${stage} : ${err.message}\n\n${advice}`);
        }
    }

    async function handleEstimateFormSubmit(
        form,
        submitter,
        event
    ) {
        if (
            !form
        ) {
            return;
        }

        if (!form.querySelector('[name="estimate[status]"],[name="estimate[status_key]"],[name="estimate[product_type_id]"]')) return;
        const statusKey =
            getStatusKeyFromForm(
                form
            );

        if (
            !CONFIG_ETATS[
                statusKey
            ]
        ) {
            return;
        }

        event.preventDefault();

        event
            .stopImmediatePropagation();

        if (
            isProcessing
        ) {
            return;
        }

        isProcessing =
            true;

        if (
            event.type === 'click'
            &&
            typeof form.reportValidity ===
                'function'
            &&
            !form.reportValidity()
        ) {
            isProcessing =
                false;

            return;
        }

        let initialEstimateId, clientInfo, referentFromForm;
        try {
            initialEstimateId = getEstimateIdFromForm(form);
            clientInfo = getClientIdFromFormDetailed(form);
            referentFromForm = getReferentUserIdFromFormDetailed(form);
        } catch (reason) {
            isProcessing = false;
            alert(reason.message);
            return;
        }

        section(
            initialEstimateId
                ? 'MODIFICATION D’UN DEVIS EXISTANT'
                : 'CRÉATION D’UN NOUVEAU DEVIS'
        );

        if (DEBUG) console.table({
            statusKey,

            clientId:
                clientInfo.clientId
                ||
                '(introuvable)',

            clientSource:
                clientInfo.source,

            initialEstimateId:
                initialEstimateId
                ||
                '(nouveau devis)',

            referentFormUserId:
                referentFromForm.userId
                ||
                '(introuvable)',

            referentFormSource:
                referentFromForm.source
        });

        try {
            if (
                !clientInfo.clientId
            ) {
                throw new Error(
                    'Client ID introuvable.'
                );
            }

            if (
                initialEstimateId
            ) {
                let referent =
                    referentFromForm;

                if (
                    !referent.userId
                ) {
                    referent =
                        getReferentUserIdFromEstimateRootDetailed(
                            document,
                            initialEstimateId
                        );
                }

                if (
                    !referent.userId
                ) {
                    const binome =
                        getBinomeUserIdFromEstimateRootDetailed(
                            document,
                            initialEstimateId
                        );

                    if (
                        binome.userId
                    ) {
                        referent = {
                            userId:
                                binome.userId,

                            source:
                                `fallback binôme → ${binome.source}`
                        };
                    }
                }

                if (
                    !referent.userId
                ) {
                    const activeUser =
                        getActiveUserInfo();

                    if (
                        !activeUser.userId
                    ) {
                        throw new Error(
                            'Référent et binôme du devis existant introuvables et utilisateur connecté non identifiable.'
                        );
                    }

                    referent =
                        activeUser;
                }

                await createTask(
                    {
                        statusKey,

                        clientId:
                            clientInfo.clientId,

                        clientSource:
                            clientInfo.source,

                        userId:
                            referent.userId,

                        referentSource:
                            referent.source,

                        estimateIdSource:
                            'ID déjà présent dans le formulaire ou son contexte'
                    },

                    initialEstimateId
                );

                submitFormNatively(
                    form,
                    submitter
                );

                return;
            }

            const idsBefore =
                collectEstimateIdsFromRoot(
                    document
                );

            section(
                'SNAPSHOT AVANT CRÉATION'
            );

            log(
                'IDs devis présents avant création :',
                Array.from(
                    idsBefore
                )
            );

            section(
                'ENREGISTREMENT DU DEVIS PAR MODULR'
            );

            log(
                '➡️ Envoi du formulaire de devis...',
                {
                    action:
                        form.action
                        ||
                        '',

                    method:
                        form.method
                        ||
                        '',

                    clientId:
                        clientInfo.clientId,

                    statusKey,

                    referentUserId:
                        referentFromForm.userId
                        ||
                        '(introuvable)'
                }
            );

            const nativeResult =
                await runNativeFormSubmitByFetch(
                    form,
                    submitter
                );

            log(
                '✅ Réponse reçue après enregistrement du devis.',
                {
                    finalUrl:
                        nativeResult.finalUrl,

                    htmlLength:
                        nativeResult.html
                            ?.length
                        ||
                        0
                }
            );

            if (getClientIdFromUrl(nativeResult.finalUrl) !== String(clientInfo.clientId)) {
                throw Error('Fiche de retour non confirmée. Aucune tâche envoyée.');
            }
            const context =
                await resolveNewEstimateContext({
                    idsBefore,

                    nativeResult,

                    referentFromForm
                });

            await createTask(
                {
                    statusKey,

                    clientId:
                        clientInfo.clientId,

                    clientSource:
                        clientInfo.source,

                    userId:
                        context.userId,

                    referentSource:
                        context.referentSource,

                    estimateIdSource:
                        context.estimateIdSource
                },

                context.estimateId
            );

            window.location.href =
                nativeResult.finalUrl;

        } catch (
            err
        ) {
            error(
                'Erreur enregistrement devis :',
                err
            );

            isProcessing =
                false;

            alert(
                "Enregistrement non confirmé. "+err.message+"\n\n"
                +
                'Merci de vérifier dans Modulr avant de refaire l’action, afin d’éviter une double tâche.'
            );
        }
    }

    function markReviewedActions() {
        for (const link of document.querySelectorAll('a[href*="estimates_update.php"][href*="status_key="]')) {
            if (!Object.hasOwn(CONFIG_ETATS,getParamFromUrl(link.href,'status_key'))) continue;
            const hint='Tâche à confirmer · v'+VERSION;
            if (!(link.title || '').includes(hint)) link.title=[link.title,hint].filter(Boolean).join(' — ');
        }
    }
    if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',markReviewedActions,{once:true});
    else markReviewedActions();

    document.addEventListener(
        'click',

        function (
            event
        ) {
            const link =
                event.target
                    .closest(
                        'a'
                    );

            if (
                link
                &&
                link.href
                &&
                link.href.includes(
                    'estimates_update.php'
                )
            ) {
                handleEstimateStatusUpdate(
                    link,
                    event
                );

                return;
            }

            const submitButton =
                event.target
                    .closest(
                        'button[type="submit"], input[type="submit"]'
                    );

            if (
                submitButton
                &&
                submitButton.form
            ) {
                lastSubmitter =
                    submitButton;

                const statusKey =
                    getStatusKeyFromForm(
                        submitButton.form
                    );

                if (
                    CONFIG_ETATS[
                        statusKey
                    ]
                ) {
                    handleEstimateFormSubmit(
                        submitButton.form,
                        submitButton,
                        event
                    );
                }
            }
        },

        true
    );

    document.addEventListener(
        'submit',

        function (
            event
        ) {
            const form =
                event.target;

            if (
                !form
            ) {
                return;
            }

            handleEstimateFormSubmit(
                form,

                event.submitter
                ||
                (lastSubmitter?.form === form ? lastSubmitter : null)
                ||
                null,

                event
            );
        },

        true
    );

    window.addEventListener(
        'load',
        cleanOldDoneKeys
    );

})();
