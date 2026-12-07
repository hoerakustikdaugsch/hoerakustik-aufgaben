-- Hörakustik Daugsch · Portal – freier VK für Zubehör in der Geräte-Datenbank
-- Hörsysteme (Kategorie „Hörsystem …“) bekommen ihren VK über die EK-Preiskategorien.
-- Alles andere (Zubehör, Ex-Hörer, Ladegeräte, Otoplastik, CROS, Demo) hat einen frei eingetragenen VK.
alter table public.device_catalog add column if not exists vk numeric;
