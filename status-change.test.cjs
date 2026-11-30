const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM, VirtualConsole } = require('jsdom');

const script = fs.readFileSync(__dirname + '/creation_tache_automatique_changement_etat_devis.user.js', 'utf8');
const link = (query = '') => '<a class="action" href="/estimates_update.php?status_key=pricing' + query + '">Changer</a>';
const field = (role, id) => '<input name="estimate[' + role + '_user_id]" value="' + id + '">';

async function click(html, { status = 200, online = true, login = 'gkalah' } = {}) {
    const dom = new JSDOM(html, {
        url: 'https://courtage.modulr.fr/client.php?client_id=42',
        runScripts: 'outside-only', virtualConsole: new VirtualConsole()
    });
    try {
        const w = dom.window;
        w.CSS = { escape: String };
        w.document.cookie = 'modulr_user=' + login;
        const posts = [];
        const alerts = [];
        w.alert = text => alerts.push(text);
        w.fetch = async (url, options) => {
            if (options.method === 'POST') {
                posts.push(new URLSearchParams(options.body));
                if (!online) throw new TypeError('Failed to fetch');
                return { ok: status === 200, status };
            }
            return { ok: true, url, text: async () => html };
        };
        w.eval(script);
        w.document.querySelector('.action').click();
        await new Promise(resolve => setImmediate(resolve));
        return { posts, alerts };
    } finally {
        dom.window.close();
    }
}

test('uses the clicked estimate marker, its binome and the explicit client', async () => {
    const html = '<section><div data-estimate-id="456">' + field('referent', '24') + '</div>'
        + '<div data-estimate-id="45">' + field('referent', '0') + field('binome', '28')
        + link('&client_id=71') + '</div></section>';
    const { posts, alerts } = await click(html);
    assert.deepEqual(alerts, []);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].get('selected_subentity_id'), 'EstimateData:45');
    assert.equal(posts[0].get('task_actors_list_id'), 'user:28');
    assert.equal(posts[0].get('entity_id'), '71');
});

test('an unselected collaborator cannot override the binome', async () => {
    const html = '<div data-estimate-id="45"><label>Référent</label><select name="referent_user_id">'
        + '<option value="0" selected>Aucun</option><option value="24">Ghais</option></select>'
        + field('binome', '28') + link('&referent_id=0') + '</div>';
    const { posts } = await click(html);
    assert.equal(posts[0].get('task_actors_list_id'), 'user:28');
});

test('an estimate ID never matches a longer ID with the same prefix', async () => {
    const html = '<section><div><a href="?estimate_id=456">Autre</a>' + field('referent', '24')
        + '</div><div>' + link('&estimate_id=45') + field('referent', '36') + '</div></section>';
    const { posts } = await click(html);
    assert.equal(posts[0].get('task_actors_list_id'), 'user:36');
});

test('ambiguous estimate stops before any task request', async () => {
    const html = '<section><div data-estimate-id="456"></div><div data-estimate-id="45"></div>' + link() + '</section>';
    const { posts, alerts } = await click(html);
    assert.equal(posts.length, 0);
    assert.match(alerts[0], /plusieurs devis/);
    assert.match(alerts[0], /Aucune demande/);
});

test('missing assignee reports the stage and no write', async () => {
    const { posts, alerts } = await click(link('&estimate_id=45'), { login: '' });
    assert.equal(posts.length, 0);
    assert.match(alerts[0], /Identification du responsable/);
    assert.match(alerts[0], /Aucune demande/);
});

for (const [name, options, reason] of [
    ['server refusal', { status: 503 }, /HTTP 503/],
    ['lost response', { online: false }, /Failed to fetch/]
]) {
    test(name + ' reports one attempted write and asks to check tasks', async () => {
        const { posts, alerts } = await click(link('&estimate_id=45&referent_id=36'), options);
        assert.equal(posts.length, 1);
        assert.match(alerts[0], reason);
        assert.match(alerts[0], /demande a été envoyée/);
    });
}
