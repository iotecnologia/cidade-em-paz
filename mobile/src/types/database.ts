// ESCRITO À MÃO a partir de supabase/migrations/ (0001_init.sql, 0002_...) (o CLI do Supabase não
// estava logado na sessão em que este arquivo foi criado). Segue o mesmo formato do
// `supabase gen types typescript`, para poder ser trocado pelo arquivo gerado depois:
//   npx supabase gen types typescript --project-id <ID> > src/types/database.ts
//
// Diferenças em relação ao que o gerador produziria:
// - `Tables` fica vazio de propósito: o app NUNCA acessa tabelas direto (só RPC), então
//   `supabase.from('reports')` vira erro de tipo. O gerador listaria as tabelas.
// - `snap_to_cell` não aparece: é interna e o EXECUTE foi revogado para o app.
// - O retorno `jsonb` de create_report/get_alert é `Json` aqui (como no gerador); o
//   formato exato desses objetos está em src/services/reports.ts.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      create_report: {
        Args: {
          p_lat: number;
          p_lng: number;
          p_category: Database['public']['Enums']['report_category'];
          p_annoyance: Database['public']['Enums']['annoyance_level'];
          p_noise_level?: Database['public']['Enums']['noise_level'];
        };
        Returns: Json;
      };
      get_active_heatmap: {
        Args: {
          p_min_lat: number;
          p_min_lng: number;
          p_max_lat: number;
          p_max_lng: number;
        };
        Returns: {
          cell_id: string;
          lat: number;
          lng: number;
          users_in_cell: number;
          users_150m: number;
          level: string;
          alert_id: string | null;
        }[];
      };
      get_alert: {
        Args: {
          p_alert_id: string;
        };
        Returns: Json;
      };
      // 0002_count_active_neighbors.sql
      count_active_neighbors: {
        Args: {
          p_lat: number;
          p_lng: number;
        };
        Returns: Json;
      };
      // 0005_renewal.sql
      get_renewal_status: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
    };
    Enums: {
      // 'animais' entrou na 0008_category_animals.sql
      report_category:
        | 'baile_festa'
        | 'bar_comercio'
        | 'carro_som'
        | 'vizinho'
        | 'evento_obra'
        | 'animais';
      annoyance_level: 'moderado' | 'alto' | 'insuportavel';
      noise_level: 'moderado' | 'alto' | 'muito_alto';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type Enums<T extends keyof Database['public']['Enums']> = Database['public']['Enums'][T];

export type ReportCategory = Enums<'report_category'>;
export type AnnoyanceLevel = Enums<'annoyance_level'>;
export type NoiseLevel = Enums<'noise_level'>;
