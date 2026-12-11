# Flujos de n8n

Acá se guardan exportados los flujos de n8n (`n8n export:workflow --all --separate --output=/workflows`),
para poder reconstruir el sistema desde cero (RNF-OPE-02). n8n nunca toca la base de Lokigi3:
llama a la API interna de la app con `LOKIGI_INTERNAL_TOKEN`.
