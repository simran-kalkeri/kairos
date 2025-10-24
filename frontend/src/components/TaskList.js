import React, { useState, useEffect } from 'react';
import axios from 'axios';

const TaskList = () => {
  const [tasks, setTasks] = useState([]);

  const fetchTasks = async () => {
    try {
      const response = await axios.get(process.env.REACT_APP_API_URL);
      setTasks(response.data);
    } catch (err) {
      console.error('Error fetching tasks:', err);
    }
  };

  const deleteTask = async (id) => {
    try {
      await axios.delete(`${process.env.REACT_APP_API_URL}/${id}`);
      setTasks(tasks.filter(task => task._id !== id));
    } catch (err) {
      console.error('Error deleting task:', err);
    }
  };

  const updateStatus = async (task) => {
    const nextStatus = task.status === 'Open' ? 'In Progress' : task.status === 'In Progress' ? 'Done' : 'Open';
    try {
      const response = await axios.put(`${process.env.REACT_APP_API_URL}/${task._id}`, { status: nextStatus });
      setTasks(tasks.map(t => t._id === task._id ? response.data : t));
    } catch (err) {
      console.error('Error updating status:', err);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, []);

  return (
    <div>
      {tasks.map(task => (
        <div key={task._id} style={{ border: '1px solid gray', padding: '10px', margin: '10px' }}>
          <h3>{task.title}</h3>
          <p>{task.description}</p>
          <p>Status: {task.status}</p>
          <button onClick={() => updateStatus(task)}>Next Status</button>
          <button onClick={() => deleteTask(task._id)}>Delete</button>
        </div>
      ))}
    </div>
  );
};

export default TaskList;
