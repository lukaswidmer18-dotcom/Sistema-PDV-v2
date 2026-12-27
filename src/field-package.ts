import type { FormField, FormKind } from "./form-fields-model";

export type FieldRoute = {
  id: string;
  route_date: string;
  promoter_id: string;
  promoter_name: string;
  pdv_id: string;
  pdv_name: string;
  clifor: string;
  order_index: number;
};

export type FieldVisit = {
  id: string;
  pdv_id: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  promoter_name: string;
  pdv_name: string;
  clifor: string;
  boxes_generated: number | null;
  sequence_justification: string | null;
  /** Saiu da Rota ou da ordem (pendência de revisão do início); o pacote de campo não envia. */
  sequence_mark?: "off_route" | "out_of_order" | null;
  incomplete_reason?: string | null;
  /** Dia da Visita no fuso da Região, gravado pelo servidor; pode faltar em Visitas antigas. */
  local_date?: string | null;
  /** Visita anulada pelo Admin: não conta como concluída, e o Promotor lê o motivo (ticket 14). */
  annulled_at?: string | null;
  annulment_reason?: string | null;
  start_latitude?: number | null;
  start_longitude?: number | null;
  start_accuracy?: number | null;
  end_latitude?: number | null;
  end_longitude?: number | null;
  end_accuracy?: number | null;
};

/** Item do checklist publicado hoje (só os ativos). A Visita em andamento usa a versão fixada nela; ver `GET /api/visits/:id/photos`. */
export type FieldChecklistItem = {
  id: string; position: number; label: string; answer_type: "photo" | "text" | "yes_no" | "multiple_choice";
  required: number; min_photos: number | null; max_photos: number | null; choices_json: string | null; photo_required: number;
};

export type FieldPackage = {
  generatedAt: string;
  /** Versão do pacote que o servidor gravou ao entregá-lo (a Visita a leva ao começar); pode faltar em pacote salvo por versão antiga. */
  packageId?: string;
  /** Datas (dia local da Região) em que o Promotor tem "Dia sem Rota"; pode faltar em pacote salvo por versão antiga. */
  dayOffDates?: string[];
  validUntil: string;
  promoter: { id: string; regionId: string; regionName: string; timeZone: string; localDate: string };
  routeWindow: { from: string; through: string };
  routes: FieldRoute[];
  /** Rotas de hoje em diante que o Admin apagou. O app avisa em texto neutro; pode faltar em pacote salvo por versão antiga. */
  deletedRoutes?: Array<{ routeDate: string }>;
  pdvs: Array<{ id: string; name: string; clifor: string; address: string; city: string; state: string }>;
  products: Array<{ pdv_id: string; id: string; name: string; brand: string; sku: string }>;
  formFields: Record<FormKind,FormField[]>;
  formRecords: Array<{
    id:string;event_id:string;kind:FormKind;product_id:string;product_name:string|null;expiration_date:string|null;quantity:number|null;
    observation:string|null;observed_price:number|null;competitor_name:string|null;competitor_price:number|null;created_at:string;
    extras:Array<{key:string;label:string;value:string|number|boolean}>;
  }>;
  /** Respostas já gravadas de itens do Checklist da Visita em andamento (vazio sem Visita em andamento). */
  checklistAnswers: Array<{ itemId: string; answer: unknown; answeredAt: string }>;
  checklist: { id: string; version: number; items: FieldChecklistItem[] } | null;
  visits: FieldVisit[];
};

type CachedFieldPackage = { promoterId: string; savedAt: string; value: FieldPackage };

const DATABASE = "primor-field-cache";
const STORE = "fieldPackages";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in globalThis)) {
      reject(new Error("Armazenamento local indisponível neste aparelho"));
      return;
    }
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath: "promoterId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Não foi possível abrir o armazenamento local"));
    request.onblocked = () => reject(new Error("Feche outra aba do Primor para atualizar o armazenamento local"));
  });
}

export async function saveFieldPackage(value: FieldPackage): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).put({ promoterId: value.promoter.id, savedAt: new Date().toISOString(), value } satisfies CachedFieldPackage);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível salvar a rota"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Salvamento da rota cancelado"));
    });
  } finally {
    database.close();
  }
}

export async function readFieldPackage(promoterId: string, now = Date.now()): Promise<FieldPackage | null> {
  const database = await openDatabase();
  try {
    const cached = await new Promise<CachedFieldPackage | undefined>((resolve, reject) => {
      const request = database.transaction(STORE, "readonly").objectStore(STORE).get(promoterId);
      request.onsuccess = () => resolve(request.result as CachedFieldPackage | undefined);
      request.onerror = () => reject(request.error ?? new Error("Não foi possível ler a rota salva"));
    });
    if (!cached || cached.promoterId !== promoterId || cached.value.promoter.id !== promoterId) return null;
    if (!Number.isFinite(Date.parse(cached.value.validUntil)) || Date.parse(cached.value.validUntil) <= now) return null;
    return cached.value;
  } finally {
    database.close();
  }
}

export async function clearFieldPackage(promoterId: string): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).delete(promoterId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível apagar a rota salva"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Remoção da rota cancelada"));
    });
  } finally {
    database.close();
  }
}
