# RotaPonto v2 — PWA de Ponto Facial 1:1 & Gestão de Frota

**Acesso HTTPS pronto para celular (GitHub Pages):**
https://marcoscosta1304-cloud.github.io/rotaponto/

O **RotaPonto v2** é um Progressive Web App (PWA) mobile-first voltado para controle de jornada de motoristas profissionais (Lei 13.103 / Portaria 671) e gestão operacional de frota, executando 100% no navegador com suporte offline via Service Worker.

## Funcionalidades Implementadas

- **Login por CPF + PIN com separação de perfis**:
  - Validação oficial de dígitos verificadores de CPF.
  - **Modo Motorista**: cockpit mobile-first para registro de jornada, paradas, histórico pessoal, comprovantes digitais e cadastro facial.
  - **Painel Gestor**: monitor da frota ao vivo, mapa radar GPS relativo, auditoria de marcações 1:1, cadastro de equipe/veículos e exportações.
- **Biometria Facial 1:1 com Câmera Frontal (`getUserMedia`)**:
  - Guia oval com análise de brilho/contraste em tempo real.
  - Comparação biométrica 1:1 local (grade de luminância normalizada + histograma de gradientes orientados HOG-lite + assinatura cromática regional) entre a **Foto Base** e a **Captura Ao Vivo**.
  - Suporte a cadastro/atualização da Foto Base direto pela câmera frontal + modo simulado opcional para testes em dispositivos sem webcam.
- **Geolocalização GPS**:
  - Captura de latitude, longitude e precisão (`±m`) com link direto para o Google Maps.
- **Veículo, Placa Mercosul e Hodômetro**:
  - Validador de placa padrão Mercosul (`ABC1D23`) e padrão anterior (`ABC-1234`) com componente visual de placa Mercosul.
  - Controle de hodômetro com validação de leitura mínima e cálculo automático de `km` percorridos.
- **Paradas e Eventos de Jornada**:
  - Início e Fim de Jornada, Refeição, Descanso (com alerta de direção contínua > 5h30), Chegada/Saída no Cliente e Carregamento/Descarga.
- **Comprovante Digital 1:1 + Hash SHA-256**:
  - Comparação facial **lado a lado** (`Foto Base` vs `Captura do Ponto`), barra de similaridade, cadeia criptográfica SHA-256 (Web Crypto API), botão de verificação de integridade ao vivo e exportação do comprovante em PNG.
- **Cálculo Automático de Horas Extras — Jornada Padrão ANTT (Lei 13.103 / CLT Art. 235-C)**:
  - Aba exclusiva **Horas Extras** no Painel Gestor com apuração automática de **Horas Normais (8h/dia)**, **HE 50%** (até o teto de 2h/dia padrão ou 4h via CCT), **HE 100% / Excedentes e Domingos**, **Tempo de Espera 30%** (carregamento/doca — Art. 235-C §8º/§9º) e **Adicional Noturno (22h–05h)**.
  - Estimativa automática de custo em **R$** por motorista e consolidado da frota, com parâmetros ANTT configuráveis pelo administrador.
  - Alertas automáticos de conformidade ANTT: direção contínua > 5h30, refeição < 1h, interjornada < 11h e teto de horas extras excedido.
- **Exportações (CSV e Espelho de Ponto PDF)**:
  - **CSV de Marcações Brutas** e **CSV de Fechamento de Horas Extras ANTT** em UTF-8 BOM com separador `;` prontos para Excel PT-BR.
  - **Espelho de Ponto em PDF (A4)** gerado nativamente no navegador (sem dependências externas/CDN), com resumo diário, colunas de Normais / HE 50% / HE 100% / Espera 30%, fechamento financeiro ANTT, detalhamento NSR + Match 1:1 + SHA-256 e campos de assinatura.
- **PWA Instalável + Modo Cabine Noturna**:
  - `manifest.webmanifest`, ícones dedicados e `sw.js` para instalação na tela inicial do Android e iOS.

## Credenciais de Demonstração

| Perfil | Nome | CPF | PIN |
| --- | --- | --- | --- |
| **Motorista** | Carlos Eduardo Silva | `123.456.789-09` | `1234` |
| **Motorista** | Fernanda Rocha Lima | `246.813.579-28` | `2345` |
| **Motorista** | João Batista Santos | `369.258.147-55` | `3456` |
| **Gestor** | Marcos Oliveira | `529.982.247-25` | `0000` |

> Na tela de login também há botões de **Acesso Rápido (1 toque)** para testar ambos os perfis imediatamente.
