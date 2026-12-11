// Dropbox credentials and refresh tokens never leave this service.
import * as core from '../_shared/core.mjs';
import { createDropboxHandler } from './handler.mjs';
Deno.serve(createDropboxHandler(core));
