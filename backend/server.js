const express = require("express");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());

// Temporary in-memory storage
let todos = [];
let nextId = 1;

// Get all todos
app.get("/api/todos", (req, res) => {
    res.json(todos);
});

// Add a todo
app.post("/api/todos", (req, res) => {
    const { task } = req.body;

    if (!task) {
        return res.status(400).json({ error: "Task is required" });
    }

    const newTodo = {
        id: nextId++,
        task,
        completed: false
    };

    todos.push(newTodo);
    res.status(201).json(newTodo);
});

// Update todo
app.put("/api/todos/:id", (req, res) => {
    const id = Number(req.params.id);
    const todo = todos.find(item => item.id === id);

    if (!todo) {
        return res.status(404).json({ error: "Todo not found" });
    }

    todo.completed = !todo.completed;
    res.json(todo);
});

// Delete todo
app.delete("/api/todos/:id", (req, res) => {
    const id = Number(req.params.id);
    todos = todos.filter(item => item.id !== id);

    res.json({ message: "Todo deleted" });
});

// Health check
app.get("/health", (req, res) => {
    res.json({ status: "OK" });
});

app.listen(PORT, () => {
    console.log(`Backend running on port ${PORT}`);
});