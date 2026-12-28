/** The title of the Wall and its total count. `count` is undefined until the saved Wall is read. */
export function WallHeading({ count }: { count: number | undefined }) {
  return (
    <>
      <h1>My wall of rejections</h1>
      <p className="count" role="status">
        {count !== undefined && `${count} ${count === 1 ? 'rejection' : 'rejections'}`}
      </p>
    </>
  )
}
