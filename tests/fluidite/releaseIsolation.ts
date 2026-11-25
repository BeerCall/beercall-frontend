import { execFileSync } from 'node:child_process';

interface ContainerInfo {
    Id: string;
    Config: {
        Labels?: Record<string, string>;
        Env?: string[];
        ExposedPorts?: Record<string, unknown>;
        Image?: string;
    };
    HostConfig?: { NetworkMode?: string };
    State?: { Running?: boolean; ExitCode?: number; Health?: { Status?: string } };
    NetworkSettings: {
        Ports: Record<string, Array<{HostIp: string; HostPort: string}> | null>;
        Networks?: Record<string, { NetworkID?: string; Aliases?: string[] }>;
    };
    Mounts: Array<{Type: string; Name?: string; Destination: string}>;
}

interface NetworkInfo {
    Id: string;
    Name: string;
    Labels?: Record<string, string>;
    Containers?: Record<string, { Name?: string }>;
}

interface VolumeInfo {
    Name: string;
    Labels?: Record<string, string>;
}

const RELEASE_PROJECT = /^beercall-release-e2e-[a-z0-9-]+$/;
const SINK_URL = 'http://notification-sink:8766/deliver';

function docker(args: string[]): string {
    return execFileSync('docker', args, {encoding: 'utf8', timeout: 10_000}).trim();
}

function inspect(container: string): ContainerInfo {
    const result = JSON.parse(docker(['inspect', container])) as ContainerInfo[];
    if (result.length !== 1) throw new Error('Inspection du conteneur de recette ambiguë');
    return result[0];
}

function inspectNetwork(networkId: string): NetworkInfo {
    let result: NetworkInfo[];
    try {
        result = JSON.parse(docker(['network', 'inspect', networkId])) as NetworkInfo[];
    } catch {
        throw new Error('Réseau de capture introuvable ou ambigu');
    }
    if (result.length !== 1) throw new Error('Réseau de capture introuvable ou ambigu');
    return result[0];
}

function inspectVolume(name: string): VolumeInfo {
    let result: VolumeInfo[];
    try {
        result = JSON.parse(docker(['volume', 'inspect', name])) as VolumeInfo[];
    } catch {
        throw new Error('Volume de qualification introuvable ou ambigu');
    }
    if (result.length !== 1) throw new Error('Volume de qualification introuvable ou ambigu');
    return result[0];
}

function containerProject(containerId: string): string {
    try {
        return docker(['inspect', '--format',
            '{{index .Config.Labels "com.docker.compose.project"}}', containerId]);
    } catch {
        throw new Error('Conteneur du réseau de capture introuvable');
    }
}

function containerNetworkAliases(containerId: string): string[] {
    try {
        const raw = docker(['inspect', '--format',
            '{{json .NetworkSettings.Networks}}', containerId]);
        const networks = JSON.parse(raw) as Record<string, { Aliases?: string[] }>;
        return Object.values(networks).flatMap((entry) => entry.Aliases ?? []);
    } catch {
        throw new Error('Conteneur du réseau de capture introuvable');
    }
}

function parseEnvironment(container: ContainerInfo): Record<string, string> {
    return Object.fromEntries((container.Config.Env ?? []).map((entry): [string, string] => {
        const separator = entry.indexOf('=');
        return [entry.slice(0, separator), entry.slice(separator + 1)];
    }));
}

function serviceContainers(project: string, service: string): string[] {
    return docker(['ps', '-aq',
        '--filter', 'label=com.docker.compose.project=' + project,
        '--filter', 'label=com.docker.compose.service=' + service])
        .split(/\r?\n/).filter(Boolean);
}

function requireService(project: string, service: string): ContainerInfo {
    const ids = serviceContainers(project, service);
    if (ids.length !== 1) throw new Error(`Service ${service} de recette absent ou ambigu`);
    const container = inspect(ids[0]);
    const labels = container.Config.Labels ?? {};
    if (labels['com.docker.compose.project'] !== project
        || labels['com.docker.compose.service'] !== service
        || labels['beercall.test'] !== 'release-e2e') {
        throw new Error(`Service ${service} hors du projet de recette`);
    }
    return container;
}

function requireRunningHealthy(container: ContainerInfo, service: string): void {
    if (container.State?.Running !== true) throw new Error(`Service ${service} arrêté`);
    if (container.State?.Health?.Status !== 'healthy') throw new Error(`Service ${service} non sain`);
}

function assertNoHostPorts(container: ContainerInfo, service: string): void {
    const published = Object.values(container.NetworkSettings.Ports)
        .some((bindings) => Array.isArray(bindings) && bindings.length > 0);
    if (published) throw new Error(`Port hôte interdit pour ${service}`);
}

function assertProjectVolumes(container: ContainerInfo, project: string, service: string): void {
    for (const mount of container.Mounts) {
        if (mount.Type === 'volume' && !(mount.Name ?? '').startsWith(project + '_')) {
            throw new Error(`Volume hors projet pour ${service}`);
        }
    }
}

function requireSingleNetwork(container: ContainerInfo, service: string): { id: string; name: string } {
    const entries = Object.entries(container.NetworkSettings.Networks ?? {});
    if (entries.length !== 1) throw new Error(`Réseau ambigu pour ${service}`);
    const [name, details] = entries[0];
    if (!details.NetworkID || !details.Aliases?.includes(service)) {
        throw new Error(`Alias réseau absent pour ${service}`);
    }
    const mode = container.HostConfig?.NetworkMode;
    if (mode !== name && mode !== details.NetworkID) {
        throw new Error(`Mode réseau non conforme pour ${service}`);
    }
    return {id: details.NetworkID, name};
}

function assertSharedCaptureNetwork(project: string, backend: ContainerInfo, proxy: ContainerInfo,
    worker: ContainerInfo, sink: ContainerInfo, database: ContainerInfo): void {
    const expected = requireSingleNetwork(backend, 'backend');
    const network = inspectNetwork(expected.id);
    if (network.Id !== expected.id
        || network.Name !== expected.name
        || !network.Name.startsWith(project + '_')
        || network.Labels?.['com.docker.compose.project'] !== project
        || !network.Labels?.['com.docker.compose.network']) {
        throw new Error('Réseau de capture hors projet');
    }
    const members: Array<[string, ContainerInfo]> = [
        ['backend', backend],
        ['nginx_beercall', proxy],
        ['notification-relay-2', worker],
        ['notification-sink', sink],
        ['db_beercall', database],
    ];
    for (const [service, container] of members) {
        const local = requireSingleNetwork(container, service);
        if (local.id !== expected.id || local.name !== expected.name) {
            throw new Error(`Réseau incohérent pour ${service}`);
        }
    }
    const attached = Object.keys(network.Containers ?? {});
    if (attached.length > 32) throw new Error('Réseau de capture ambigu');
    const owners = new Map<string, string>([
        ['backend', backend.Id],
        ['nginx_beercall', proxy.Id],
        ['notification-relay-2', worker.Id],
        ['notification-sink', sink.Id],
        ['db_beercall', database.Id],
    ]);
    for (const containerId of attached) {
        if (containerProject(containerId) !== project) {
            throw new Error('Conteneur étranger sur le réseau de capture');
        }
        for (const alias of containerNetworkAliases(containerId)) {
            const owner = owners.get(alias);
            if (owner !== undefined && owner !== containerId) {
                throw new Error('Alias réseau ambigu pour la capture');
            }
        }
    }
}

function assertCaptureDatabaseVolume(database: ContainerInfo, project: string): void {
    const data = database.Mounts.find((mount) => mount.Destination === '/var/lib/postgresql/data');
    if (!data || data.Type !== 'volume' || !data.Name?.startsWith(project + '_')) {
        throw new Error('Volume PostgreSQL hors projet');
    }
    const volume = inspectVolume(data.Name);
    if (volume.Name !== data.Name
        || volume.Labels?.['com.docker.compose.project'] !== project) {
        throw new Error('Volume PostgreSQL hors projet');
    }
}

function assertCaptureDatabase(project: string, database: ContainerInfo): void {
    requireRunningHealthy(database, 'db_beercall');
    assertNoHostPorts(database, 'db_beercall');
    assertProjectVolumes(database, project, 'db_beercall');
    const environment = parseEnvironment(database);
    if (!database.Config.Image?.startsWith('postgres:')
        || !database.Config.ExposedPorts?.['5432/tcp']
        || environment.POSTGRES_DB !== 'beercall_fluidite_demo') {
        throw new Error('PostgreSQL de qualification non conforme');
    }
    assertCaptureDatabaseVolume(database, project);
}

function assertCaptureDatabaseUrl(raw: string | undefined): void {
    if (!raw) throw new Error('Connexion PostgreSQL de qualification absente');
    let database: URL;
    try {
        database = new URL(raw.replace('postgresql+psycopg:', 'postgresql:'));
    } catch {
        throw new Error('Connexion PostgreSQL de qualification invalide');
    }
    if (database.protocol !== 'postgresql:'
        || database.hostname !== 'db_beercall'
        || database.port !== '5432'
        || database.pathname !== '/beercall_fluidite_demo'
        || database.search !== ''
        || database.hash !== '') {
        throw new Error('Connexion PostgreSQL de qualification non conforme');
    }
}

function isValidSinkSecret(secret: string | undefined): secret is string {
    if (!secret || secret.length > 512) return false;
    for (const character of secret) {
        const code = character.codePointAt(0) ?? 0;
        if (code < 33 || code > 126) return false;
    }
    return true;
}

/** Sink mode is either fully configured or truly absent; partial states fail closed. */
function assertPushCaptureIsolation(project: string, backend: ContainerInfo, proxy: ContainerInfo,
    backendEnvironment: Record<string, string>): void {
    const sinkUrl = backendEnvironment.E2E_PUSH_SINK_URL;
    const secret = backendEnvironment.PUSH_SINK_SECRET;
    const sinkConfigured = Boolean(sinkUrl) || Boolean(secret);
    const sinkIds = serviceContainers(project, 'notification-sink');
    const workerIds = serviceContainers(project, 'notification-relay-2');

    if (!sinkConfigured) {
        // Legacy mode is accepted only when no sink/worker is present at all.
        if (sinkIds.length !== 0 || workerIds.length !== 0) {
            throw new Error('Configuration de capture push partielle');
        }
        return;
    }
    if (!sinkUrl || !secret) throw new Error('Configuration de capture push incomplète');
    if (sinkUrl !== SINK_URL) throw new Error('URL de capture push non conforme');
    if (!isValidSinkSecret(secret)) throw new Error('Secret de capture push invalide');

    const worker = requireService(project, 'notification-relay-2');
    const sink = requireService(project, 'notification-sink');
    const database = requireService(project, 'db_beercall');
    requireRunningHealthy(backend, 'backend');
    requireRunningHealthy(worker, 'notification-relay-2');
    requireRunningHealthy(sink, 'notification-sink');
    assertCaptureDatabase(project, database);
    assertCaptureDatabaseUrl(backendEnvironment.DATABASE_URL);
    assertNoHostPorts(worker, 'notification-relay-2');
    assertNoHostPorts(sink, 'notification-sink');
    assertProjectVolumes(worker, project, 'notification-relay-2');
    assertProjectVolumes(sink, project, 'notification-sink');

    const workerEnvironment = parseEnvironment(worker);
    const sinkEnvironment = parseEnvironment(sink);
    if (workerEnvironment.APP_ENV !== 'test'
        || workerEnvironment.FIREBASE_CREDENTIALS_PATH !== '') {
        throw new Error('Worker de capture hors cadre test');
    }
    if (workerEnvironment.E2E_PUSH_SINK_URL !== SINK_URL) {
        throw new Error('URL de capture du worker non conforme');
    }
    if (!workerEnvironment.DATABASE_URL
        || workerEnvironment.DATABASE_URL !== backendEnvironment.DATABASE_URL) {
        throw new Error('Worker et API ne ciblent pas la même base de recette');
    }
    const secrets = [secret, workerEnvironment.PUSH_SINK_SECRET, sinkEnvironment.PUSH_SINK_SECRET];
    if (secrets.some((value) => value !== secret)) {
        throw new Error('Secret de capture incohérent');
    }
    assertSharedCaptureNetwork(project, backend, proxy, worker, sink, database);
}

/** Fail closed before destructive fixtures: HTTP and SQL must target the same disposable project. */
export function assertReleaseIsolation(baseURL: string | undefined): void {
    const backendId = process.env.FLUIDITE_BACKEND_CONTAINER;
    if (!backendId || !baseURL) throw new Error('Recette isolée requise : URL et backend explicites');
    const url = new URL(baseURL);
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
        throw new Error('Recette isolée requise : endpoint HTTP loopback uniquement');
    }
    const backend = inspect(backendId);
    const labels = backend.Config.Labels ?? {};
    const project = labels['com.docker.compose.project'] ?? '';
    if (!RELEASE_PROJECT.test(project)
        || labels['com.docker.compose.service'] !== 'backend'
        || labels['beercall.test'] !== 'release-e2e') {
        throw new Error('Backend hors projet de release E2E jetable');
    }
    const environment = parseEnvironment(backend);
    if (environment.APP_ENV !== 'test' || environment.FIREBASE_CREDENTIALS_PATH !== '') {
        throw new Error('Recette isolée requise : APP_ENV=test et Firebase désactivé');
    }
    const databaseUrl = environment.DATABASE_URL;
    if (!databaseUrl) throw new Error('Base hors réseau de la recette isolée');
    let database: URL;
    try {
        database = new URL(databaseUrl.replace('postgresql+psycopg:', 'postgresql:'));
    } catch {
        throw new Error('Base hors réseau de la recette isolée');
    }
    if (database.protocol !== 'postgresql:' || database.hostname !== 'db_beercall') {
        throw new Error('Base hors réseau de la recette isolée');
    }
    const uploads = backend.Mounts.find((mount) => mount.Destination === '/app/uploads');
    if (uploads?.Type !== 'volume' || !uploads.Name?.startsWith(project + '_')) {
        throw new Error('Volume uploads hors projet de recette isolée');
    }
    const proxyIds = docker(['ps', '-q', '--filter', 'label=com.docker.compose.project=' + project,
        '--filter', 'label=com.docker.compose.service=nginx_beercall']).split(/\r?\n/).filter(Boolean);
    if (proxyIds.length !== 1) throw new Error('Proxy de recette isolée absent ou ambigu');
    const proxy = inspect(proxyIds[0]);
    const bindings = proxy.NetworkSettings.Ports['80/tcp'] ?? [];
    if (proxy.Config.Labels?.['com.docker.compose.project'] !== project
        || !bindings.some((binding) => ['127.0.0.1', '::1'].includes(binding.HostIp)
            && binding.HostPort === (url.port || '80'))) {
        throw new Error('URL HTTP et backend ne ciblent pas le même projet isolé');
    }
    assertPushCaptureIsolation(project, backend, proxy, environment);
}
