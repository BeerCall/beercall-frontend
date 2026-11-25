import { execFileSync } from 'node:child_process';

interface ContainerInfo {
    Config: { Labels?: Record<string, string>; Env?: string[] };
    State?: { Running?: boolean; ExitCode?: number; Health?: { Status?: string } };
    NetworkSettings: { Ports: Record<string, Array<{HostIp: string; HostPort: string}> | null> };
    Mounts: Array<{Type: string; Name?: string; Destination: string}>;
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

function isValidSinkSecret(secret: string | undefined): secret is string {
    if (!secret || secret.length > 512) return false;
    for (const character of secret) {
        const code = character.codePointAt(0) ?? 0;
        if (code < 33 || code > 126) return false;
    }
    return true;
}

/** Sink mode is either fully configured or truly absent; partial states fail closed. */
function assertPushCaptureIsolation(project: string, backend: ContainerInfo,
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
    requireRunningHealthy(backend, 'backend');
    requireRunningHealthy(worker, 'notification-relay-2');
    requireRunningHealthy(sink, 'notification-sink');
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
    assertPushCaptureIsolation(project, backend, environment);
}
