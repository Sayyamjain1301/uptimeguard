function Loader({ text = 'Loading...' }) {
  return (
    <p className="loader" role="status">
      {text}
    </p>
  );
}

export default Loader;
