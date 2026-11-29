-- Hörakustik Daugsch · Portal – Website-Chat
-- Ergänzt die Tabellen des Website-Chats (angelegt von der Website, siehe
-- hoerakustik-website/supabase/migrations/20261129_website_chat.sql) für das Portal.
-- Kann gefahrlos erneut ausgeführt werden.

-- Rechte: nur angemeldete Team-Mitglieder, niemals anonyme Besucher
grant select, update on public.web_chat_conversations to authenticated;
grant select, insert on public.web_chat_messages to authenticated;
grant select, update on public.web_chat_callbacks to authenticated;
revoke all on public.web_chat_conversations, public.web_chat_messages, public.web_chat_callbacks from anon;

-- Live-Updates auch für Rückrufwünsche
do $$
begin
  begin
    alter publication supabase_realtime add table public.web_chat_callbacks;
  exception when duplicate_object then null;
  end;
end $$;
