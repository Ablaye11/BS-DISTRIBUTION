// Types de secours en attendant l'installation complète de node_modules dans le backend
declare module 'express' {
  import { IncomingMessage, ServerResponse } from 'http';
  
  export interface Request extends IncomingMessage {
    body: any;
    params: Record<string, string>;
    query: Record<string, any>;
  }
  
  export interface Response extends ServerResponse {
    status(code: number): this;
    json(body: any): this;
    send(body: any): this;
  }
  
  export type RequestHandler = (req: Request, res: Response, next?: any) => any;
  
  export interface Express {
    use(...handlers: any[]): this;
    get(path: string, ...handlers: RequestHandler[]): this;
    post(path: string, ...handlers: RequestHandler[]): this;
    put(path: string, ...handlers: RequestHandler[]): this;
    delete(path: string, ...handlers: RequestHandler[]): this;
    listen(port: number | string, callback?: () => void): any;
  }
  
  function express(): Express;
  namespace express {
    export function json(): RequestHandler;
    export function urlencoded(options?: any): RequestHandler;
  }
  export default express;
}

declare module 'cors' {
  import { RequestHandler } from 'express';
  function cors(options?: any): RequestHandler;
  export default cors;
}

