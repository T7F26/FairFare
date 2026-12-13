// Notice shown in Review Updates when the uploaded file has no fare data.
export default function NoFareDataNotice() {
  return (
    <p className="message" role="status">
      This file has no fare data, so fares were not changed.
    </p>
  );
}
