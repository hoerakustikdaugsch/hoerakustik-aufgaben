-- Hörakustik Daugsch · Portal – abweichender VK je Gerät
-- Leer = VK der Preiskategorie (EK-Band). Gefüllt = dieser VK privat je Seite;
-- der Kassen-Eigenanteil ergibt sich daraus minus Kassenanteil.
alter table public.devices add column if not exists vk_override numeric;
