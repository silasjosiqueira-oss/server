
const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const path = require("path");
const mysql = require("mysql2/promise");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

// =============================
// Middlewares
// =============================
app.use(cors());
app.use(bodyParser.json());

// =============================
// Servir arquivos estáticos
// =============================
app.use(express.static(path.join(__dirname, "pages")));
app.use("/css", express.static(path.join(__dirname, "css")));
app.use("/js", express.static(path.join(__dirname, "js")));
app.use("/img", express.static(path.join(__dirname, "img")));

// =============================
// Função helper para sanitizar valores undefined
// =============================
function sanitizeValue(value) {
  return value === undefined || value === '' ? null : value;
}

// =============================
// Configuração do Pool de Conexão MySQL
// =============================
let pool;

async function initializeDatabase() {
  try {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || 'Jose@.123',
      database: process.env.DB_NAME || 'sistema_assistencia',
      port: process.env.DB_PORT || 3306,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });

    // Testar a conexão
    const connection = await pool.getConnection();
    console.log('✅ Conectado ao banco de dados MySQL');
    connection.release();
  } catch (error) {
    console.error('❌ Erro ao conectar ao MySQL:', error);
    console.log('⚠️ Continuando com dados em memória...');
  }
}

// =============================
// Rota inicial
// =============================
app.get("/", (req, res) => {
  res.send("API do Sistema de Atendimento está rodando 🚀");
});

// =============================
// Dados em memória (mantidos para compatibilidade)
// =============================
let beneficios = {
  movimentacao: [],
  bolsa: [],
  eventuais: [],
  bpc: []
};
let idMov = 1, idBolsa = 1, idEventual = 1, idBpc = 1;

let eventos = [
  {
    id: 1,
    tipo: "agendamento",
    titulo: "Atendimento - Ana Costa",
    descricao: "Atendimento psicológico - Segunda sessão",
    data: "2025-09-05",
    hora: "14:00",
    duracao: 60,
    participantes: ["Ana Silva"],
    local: "CRAS Centro",
    status: "confirmado"
  }
];
let nextEventoId = 2;

let agendamentos = [
  {
    id: 1,
    usuario: "Ana Costa",
    servico: "Atendimento Psicológico",
    data: "2025-09-05",
    hora: "14:00",
    profissional: "Ana Silva",
    status: "confirmado",
    observacoes: "Segunda sessão"
  }
];
let nextAgendamentoId = 2;

let atividades = [
  {
    id: 1,
    atividade: "Oficina de Artesanato",
    descricao: "Confecção de peças artesanais com materiais reciclados",
    dia: "Quintas",
    horario: "14:00-16:00",
    participantes: 12,
    responsavel: "Ana Silva",
    status: "ativo"
  }
];
let nextAtividadeId = 2;

let institucional = [
  {
    id: 1,
    titulo: "Reunião com Conselho Tutelar",
    descricao: "Reunião de alinhamento de casos e fluxos de atendimento",
    data: "2025-09-08",
    hora: "14:00",
    participantes: ["Equipe CRAS", "Conselho Tutelar"],
    local: "CRAS Centro",
    status: "agendado"
  }
];
let nextInstitucionalId = 2;

// =============================
// ROTAS DE ATENDIMENTOS (COM MYSQL)
// =============================

// GET - Buscar todos os atendimentos
app.get("/atendimentos", async (req, res) => {
  try {
    if (!pool) {
      return res.json([]);
    }

    const [rows] = await pool.execute(`
      SELECT
        a.id_atendimento as id,
        CONCAT('00000', a.id_atendimento) as registro,
        a.data_atendimento as dataHora,
        u.nome_completo as nomeCompleto,
        u.nome_completo as nomeUsuario,
        u.cpf,
        u.telefone,
        u.bairro,
        CONCAT(IFNULL(p.nome_profissional, 'Não atribuído'), ' - ', IFNULL(p.cargo, '')) as tecnicoResponsavel,
        a.tipo_atendimento as tipoAtendimento,
        a.status,
        a.prioridade,
        a.observacoes
      FROM atendimentos a
      LEFT JOIN usuarios u ON a.id_usuario = u.id_usuario
      LEFT JOIN profissionais p ON a.id_profissional = p.id_profissional
      ORDER BY a.data_atendimento DESC
    `);

    const atendimentosFormatados = rows.map(row => ({
      ...row,
      motivosAtendimento: [],
      status: row.status?.replace(' ', '-') || 'aguardando',
      unidade: 'CRAS Centro',
      formatoAtendimento: 'presencial',
      descricaoDemanda: row.observacoes || ''
    }));

    res.json(atendimentosFormatados);
  } catch (error) {
    console.error('Erro ao buscar atendimentos:', error);
    res.status(500).json({ error: 'Erro ao buscar atendimentos' });
  }
});

// GET - Buscar atendimento específico
app.get("/atendimentos/:id", async (req, res) => {
  try {
    if (!pool) {
      return res.status(404).json({ message: "Atendimento não encontrado" });
    }

    const [rows] = await pool.execute(`
      SELECT
        a.*,
        u.nome_completo as nomeUsuario,
        u.cpf,
        u.telefone,
        u.email,
        u.endereco,
        u.bairro,
        p.nome_profissional as nomeProfissional
      FROM atendimentos a
      LEFT JOIN usuarios u ON a.id_usuario = u.id_usuario
      LEFT JOIN profissionais p ON a.id_profissional = p.id_profissional
      WHERE a.id_atendimento = ?
    `, [req.params.id]);

    if (rows.length === 0) {
      return res.status(404).json({ message: "Atendimento não encontrado" });
    }

    res.json(rows[0]);
  } catch (error) {
    console.error('Erro ao buscar atendimento:', error);
    res.status(500).json({ error: 'Erro ao buscar atendimento' });
  }
});

// POST - Criar novo atendimento
app.post("/atendimentos", async (req, res) => {
  try {
    if (!pool) {
      const atendimento = {
        id: Date.now(),
        registro: String(Date.now()).slice(-6),
        ...req.body
      };
      return res.status(201).json(atendimento);
    }

    const {
      nomeCompleto,
      cpf,
      telefone,
      email,
      endereco,
      bairro,
      // Campos que podem vir do frontend mas não existem na tabela atual
      cidade,
      estado,
      cep,
      dataNascimento,
      tecnicoResponsavel,
      tipoAtendimento,
      status = 'aguardando',
      prioridade = 'normal',
      descricaoDemanda,
      observacoes,
      motivosAtendimento
    } = req.body;

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      // 1. Verificar se o usuário já existe pelo CPF
      let id_usuario;
      if (cpf) {
        const [usuarios] = await connection.execute(
          'SELECT id_usuario FROM usuarios WHERE cpf = ?',
          [sanitizeValue(cpf)]
        );

        if (usuarios.length > 0) {
          id_usuario = usuarios[0].id_usuario;
          // Atualizar dados do usuário existente (usando apenas campos que existem na tabela)
          await connection.execute(`
            UPDATE usuarios
            SET nome_completo = ?, telefone = ?, email = ?,
                endereco = ?, bairro = ?
            WHERE id_usuario = ?
          `, [
            sanitizeValue(nomeCompleto),
            sanitizeValue(telefone),
            sanitizeValue(email),
            sanitizeValue(endereco),
            sanitizeValue(bairro),
            id_usuario
          ]);
        } else {
          // Criar novo usuário (usando apenas campos que existem na tabela)
          const [resultUsuario] = await connection.execute(`
            INSERT INTO usuarios (nome_completo, cpf, telefone, email,
                                 endereco, bairro, data_nascimento)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `, [
            sanitizeValue(nomeCompleto),
            sanitizeValue(cpf),
            sanitizeValue(telefone),
            sanitizeValue(email),
            sanitizeValue(endereco),
            sanitizeValue(bairro),
            sanitizeValue(dataNascimento)
          ]);
          id_usuario = resultUsuario.insertId;
        }
      }

      // 2. Buscar o ID do profissional
      let id_profissional = null;
      if (tecnicoResponsavel) {
        const [profissionais] = await connection.execute(
          'SELECT id_profissional FROM profissionais WHERE nome_profissional LIKE ?',
          [`%${tecnicoResponsavel.split(' - ')[0]}%`]
        );
        if (profissionais.length > 0) {
          id_profissional = profissionais[0].id_profissional;
        }
      }

      // 3. Mapear tipo de atendimento para o enum do banco
      let tipoAtendimentoDB = 'outros';
      if (tipoAtendimento?.toLowerCase().includes('psicol')) {
        tipoAtendimentoDB = 'psicologia';
      } else if (tipoAtendimento?.toLowerCase().includes('social')) {
        tipoAtendimentoDB = 'social';
      }

      // 4. Mapear status para o enum do banco
      let statusDB = 'aguardando';
      if (status === 'em-andamento' || status === 'em andamento') {
        statusDB = 'em andamento';
      } else if (status === 'concluido' || status === 'concluído') {
        statusDB = 'concluído';
      }

      // 5. Combinar observações, descrição e motivos em um texto
      let observacoesCompletas = '';
      if (motivosAtendimento && motivosAtendimento.length > 0) {
        const motivosTexto = Array.isArray(motivosAtendimento) ? motivosAtendimento.join(', ') : motivosAtendimento;
        observacoesCompletas += `Motivos: ${motivosTexto}\n`;
      }
      if (descricaoDemanda) {
        observacoesCompletas += `Demanda: ${descricaoDemanda}\n`;
      }
      if (observacoes) {
        observacoesCompletas += `Observações: ${observacoes}`;
      }

      // Adicionar informações de localização se fornecidas (para registro)
      if (cidade || estado || cep) {
        observacoesCompletas += `\nLocalização: ${cidade || ''} - ${estado || ''} - CEP: ${cep || ''}`;
      }

      observacoesCompletas = observacoesCompletas.trim();

      // 6. Criar o atendimento
      const [resultAtendimento] = await connection.execute(`
        INSERT INTO atendimentos (
          id_usuario, id_profissional, tipo_atendimento, status,
          prioridade, observacoes, data_atendimento
        ) VALUES (?, ?, ?, ?, ?, ?, CURDATE())
      `, [
        sanitizeValue(id_usuario),
        sanitizeValue(id_profissional),
        sanitizeValue(tipoAtendimentoDB),
        sanitizeValue(statusDB),
        sanitizeValue(prioridade) || 'normal',
        sanitizeValue(observacoesCompletas)
      ]);

      await connection.commit();

      // Retornar o atendimento criado
      const novoAtendimento = {
        id: resultAtendimento.insertId,
        registro: String(resultAtendimento.insertId).padStart(6, '0'),
        dataHora: new Date().toISOString(),
        nomeCompleto,
        nomeUsuario: nomeCompleto,
        cpf,
        telefone,
        bairro,
        tecnicoResponsavel,
        tipoAtendimento,
        status,
        prioridade,
        observacoes: observacoesCompletas,
        motivosAtendimento,
        descricaoDemanda,
        unidade: 'CRAS Centro',
        formatoAtendimento: 'presencial'
      };

      res.status(201).json(novoAtendimento);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    console.error('Erro ao criar atendimento:', error);
    res.status(500).json({ error: 'Erro ao criar atendimento' });
  }
});

// PUT - Atualizar atendimento completo
app.put("/atendimentos/:id", async (req, res) => {
  try {
    if (!pool) {
      return res.status(404).json({ message: "Atendimento não encontrado" });
    }

    const {
      nomeCompleto,
      cpf,
      telefone,
      email,
      endereco,
      bairro,
      dataNascimento,
      tecnicoResponsavel,
      tipoAtendimento,
      status,
      prioridade,
      descricaoDemanda,
      observacoes,
      motivosAtendimento
    } = req.body;

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      // 1. Buscar o atendimento para obter o id_usuario
      const [atendimentoRows] = await connection.execute(
        'SELECT id_usuario, id_profissional FROM atendimentos WHERE id_atendimento = ?',
        [req.params.id]
      );

      if (atendimentoRows.length === 0) {
        throw new Error('Atendimento não encontrado');
      }

      const { id_usuario } = atendimentoRows[0];

      // 2. Atualizar dados do usuário se necessário
      if (id_usuario && (nomeCompleto || telefone || email || endereco || bairro)) {
        await connection.execute(`
          UPDATE usuarios
          SET nome_completo = COALESCE(?, nome_completo),
              telefone = COALESCE(?, telefone),
              email = COALESCE(?, email),
              endereco = COALESCE(?, endereco),
              bairro = COALESCE(?, bairro),
              data_nascimento = COALESCE(?, data_nascimento)
          WHERE id_usuario = ?
        `, [
          sanitizeValue(nomeCompleto),
          sanitizeValue(telefone),
          sanitizeValue(email),
          sanitizeValue(endereco),
          sanitizeValue(bairro),
          sanitizeValue(dataNascimento),
          id_usuario
        ]);
      }

      // 3. Buscar ID do profissional se mudou
      let id_profissional = null;
      if (tecnicoResponsavel) {
        const [profissionais] = await connection.execute(
          'SELECT id_profissional FROM profissionais WHERE nome_profissional LIKE ?',
          [`%${tecnicoResponsavel.split(' - ')[0]}%`]
        );
        if (profissionais.length > 0) {
          id_profissional = profissionais[0].id_profissional;
        }
      }

      // 4. Mapear tipo de atendimento
      let tipoAtendimentoDB = 'outros';
      if (tipoAtendimento?.toLowerCase().includes('psicol')) {
        tipoAtendimentoDB = 'psicologia';
      } else if (tipoAtendimento?.toLowerCase().includes('social')) {
        tipoAtendimentoDB = 'social';
      }

      // 5. Mapear status
      let statusDB = 'aguardando';
      if (status === 'em-andamento' || status === 'em andamento') {
        statusDB = 'em andamento';
      } else if (status === 'concluido' || status === 'concluído') {
        statusDB = 'concluído';
      } else if (status === 'cancelado') {
        statusDB = 'cancelado';
      }

      // 6. Combinar observações
      let observacoesCompletas = '';
      if (motivosAtendimento && motivosAtendimento.length > 0) {
        const motivosTexto = Array.isArray(motivosAtendimento) ? motivosAtendimento.join(', ') : motivosAtendimento;
        observacoesCompletas += `Motivos: ${motivosTexto}\n`;
      }
      if (descricaoDemanda) {
        observacoesCompletas += `Demanda: ${descricaoDemanda}\n`;
      }
      if (observacoes) {
        observacoesCompletas += `Observações: ${observacoes}`;
      }
      observacoesCompletas = observacoesCompletas.trim();

      // 7. Atualizar o atendimento
      await connection.execute(`
        UPDATE atendimentos
        SET id_profissional = COALESCE(?, id_profissional),
            tipo_atendimento = COALESCE(?, tipo_atendimento),
            status = COALESCE(?, status),
            prioridade = COALESCE(?, prioridade),
            observacoes = COALESCE(?, observacoes)
        WHERE id_atendimento = ?
      `, [
        sanitizeValue(id_profissional),
        sanitizeValue(tipoAtendimentoDB),
        sanitizeValue(statusDB),
        sanitizeValue(prioridade),
        sanitizeValue(observacoesCompletas),
        req.params.id
      ]);

      await connection.commit();
      res.json({ message: "Atendimento atualizado com sucesso", id: req.params.id });

    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

  } catch (error) {
    console.error('Erro ao atualizar atendimento:', error);
    res.status(500).json({ error: 'Erro ao atualizar atendimento: ' + error.message });
  }
});

// DELETE - Remover atendimento
app.delete("/atendimentos/:id", async (req, res) => {
  try {
    if (!pool) {
      return res.json({ message: "Atendimento removido com sucesso" });
    }

    await pool.execute('DELETE FROM atendimentos WHERE id_atendimento = ?', [req.params.id]);
    res.json({ message: "Atendimento removido com sucesso" });
  } catch (error) {
    console.error('Erro ao remover atendimento:', error);
    res.status(500).json({ error: 'Erro ao remover atendimento' });
  }
});

// =============================
// ROTAS AUXILIARES PARA O SISTEMA
// =============================

// GET - Buscar profissionais
app.get("/profissionais", async (req, res) => {
  try {
    if (!pool) {
      return res.json([
        { id: 1, nome: "Ana Costa - Assistente Social" },
        { id: 2, nome: "Carlos Santos - Psicólogo" }
      ]);
    }

    const [rows] = await pool.execute(
      'SELECT id_profissional as id, CONCAT(nome_profissional, " - ", IFNULL(cargo, "")) as nome FROM profissionais ORDER BY nome_profissional'
    );
    res.json(rows);
  } catch (error) {
    console.error('Erro ao buscar profissionais:', error);
    res.status(500).json({ error: 'Erro ao buscar profissionais' });
  }
});

// GET - Buscar usuários
app.get("/usuarios", async (req, res) => {
  try {
    if (!pool) {
      return res.json([]);
    }

    const [rows] = await pool.execute(`
      SELECT
        id_usuario as id,
        nome_completo as nome,
        cpf,
        telefone,
        email,
        bairro
      FROM usuarios
      ORDER BY nome_completo
    `);
    res.json(rows);
  } catch (error) {
    console.error('Erro ao buscar usuários:', error);
    res.status(500).json({ error: 'Erro ao buscar usuários' });
  }
});

// POST - Criar usuário diretamente
app.post("/usuarios", async (req, res) => {
  try {
    if (!pool) {
      return res.status(500).json({ error: 'Banco de dados não disponível' });
    }

    const {
      nomeCompleto,
      cpf,
      telefone,
      email,
      endereco,
      bairro,
      dataNascimento
    } = req.body;

    const [result] = await pool.execute(`
      INSERT INTO usuarios (nome_completo, cpf, telefone, email, endereco, bairro, data_nascimento)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      sanitizeValue(nomeCompleto),
      sanitizeValue(cpf),
      sanitizeValue(telefone),
      sanitizeValue(email),
      sanitizeValue(endereco),
      sanitizeValue(bairro),
      sanitizeValue(dataNascimento)
    ]);

    const novoUsuario = {
      id: result.insertId,
      nomeCompleto,
      cpf,
      telefone,
      email,
      endereco,
      bairro,
      dataNascimento
    };

    res.status(201).json(novoUsuario);
  } catch (error) {
    console.error('Erro ao criar usuário:', error);
    if (error.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ error: 'CPF já cadastrado' });
    } else {
      res.status(500).json({ error: 'Erro ao criar usuário' });
    }
  }
});

// =============================
// Rotas mantidas em memória (Benefícios, Eventos, etc.)
// =============================

// Benefícios - Movimentação
app.get("/beneficios/movimentacao", (req, res) => res.json(beneficios.movimentacao));
app.post("/beneficios/movimentacao", (req, res) => {
  const novo = { id: idMov++, ...req.body };
  beneficios.movimentacao.push(novo);
  res.status(201).json(novo);
});

// Eventos
app.get("/eventos", (req, res) => res.json(eventos));
app.post("/eventos", (req, res) => {
  const novo = { id: nextEventoId++, ...req.body };
  eventos.push(novo);
  res.status(201).json(novo);
});

// Agendamentos
app.get("/agendamentos", (req, res) => res.json(agendamentos));
app.post("/agendamentos", (req, res) => {
  const novo = { id: nextAgendamentoId++, ...req.body };
  agendamentos.push(novo);
  res.status(201).json(novo);
});

// Atividades
app.get("/atividades", (req, res) => res.json(atividades));
app.post("/atividades", (req, res) => {
  const nova = { id: nextAtividadeId++, ...req.body };
  atividades.push(nova);
  res.status(201).json(nova);
});

// Institucional
app.get("/institucional", (req, res) => res.json(institucional));
app.post("/institucional", (req, res) => {
  const novo = { id: nextInstitucionalId++, ...req.body };
  institucional.push(novo);
  res.status(201).json(novo);
});

// =============================
// Iniciar servidor
// =============================
async function startServer() {
  await initializeDatabase();

  app.listen(PORT, () => {
    console.log(`✅ Servidor rodando em http://localhost:${PORT}`);
    console.log(`📊 Sistema de Assistência Social - API disponível`);
    console.log(`🔄 Rotas de Atendimentos integradas com MySQL`);
    console.log(`📅 Outras rotas funcionando com dados em memória`);
    console.log(`🗄️ Estrutura de tabela alinhada com banco de dados`);
  });
}

startServer();
