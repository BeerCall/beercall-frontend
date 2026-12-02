import {SDK_VERSION} from 'firebase/app';
import {connectDatabaseEmulator, type Database} from 'firebase/database';

/**
 * Local-only compatibility adapter, explicitly approved for HTTPS/PWA recipe.
 * SDK 12.11.0 otherwise forces plaintext for an emulator, or follows its
 * internal advertised address. Never patch dependencies or use mockUserToken.
 * Refuse unknown SDK versions/shapes before starting any database operation.
 */
export function connectLocalDatabaseTls(database: Database, endpoint: URL): void {
    const project = 'demo-beercall-local';
    const host = endpoint.hostname;
    const localHost = host === 'localhost' || host === '127.0.0.1'
        || /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)
        || /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
        || /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host);
    if (SDK_VERSION !== '12.11.0' || database.app.options.projectId !== project
        || !localHost || endpoint.protocol !== 'https:' || endpoint.port !== '9443'
        || endpoint.pathname !== '/' || endpoint.username || endpoint.password
        || endpoint.searchParams.get('ns') !== project) {
        throw new Error('Unsupported local Firebase TLS configuration.');
    }
    const internal = database as unknown as {
        _instanceStarted?: boolean;
        _repoInternal?: {repoInfo_?: {
            host: string; namespace: string; isUsingEmulator: boolean; secure: boolean;
        }};
    };
    if (internal._instanceStarted !== false || !internal._repoInternal?.repoInfo_) {
        throw new Error('Unsupported or already started Firebase database.');
    }
    connectDatabaseEmulator(database, endpoint.hostname, Number(endpoint.port));
    const info = internal._repoInternal.repoInfo_;
    if (!info || info.host !== endpoint.host || info.namespace !== project
        || info.isUsingEmulator !== true || info.secure !== false) {
        throw new Error('Unexpected Firebase emulator transport state.');
    }
    // The sole internal adaptation: retain emulator host pinning, but use WSS.
    info.secure = true;
}
