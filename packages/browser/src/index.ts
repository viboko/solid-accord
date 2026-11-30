/**
 * `@viboko/solid-accord-browser`: the client a web app uses to save a child's work, in the browser, and to their Pod
 * once they connect one: what Solid Accord does with the Pod, and the types an app needs with it.
 * @packageDocumentation
 */

export {createClient} from './client';
export type {Client, ClientOptions, Work} from './client';
export type {AccordErrorCode, AccordErrorParams, AccordErrorParamsByCode} from './errors';
export type {ClientState, FailedStatus, PodState, SaveResult, SaveStatus, WorkState} from './state';
export type {WorkKind} from './work-kind';
export type {ClientIdentity} from '@viboko/solid-accord-core/client-id';
